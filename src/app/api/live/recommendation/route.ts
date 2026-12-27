import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { fetchMaltaWeather } from '@/lib/adapters/weather';
import { fetchMaltaTraffic } from '@/lib/adapters/traffic';
import { fetchMaltaAirportData } from '@/lib/adapters/airport';
import { fetchVallettaCruiseData } from '@/lib/adapters/cruise';
import { fetchMaltaEvents } from '@/lib/adapters/events';
import { scoreAllZones } from '@/lib/engine/scoring';
import { applyRecommendationHysteresis, HysteresisState } from '@/lib/engine/hysteresis';
import { ALL_ZONE_IDS } from '@/config/zones';
import {
  Coordinates,
  ZoneId,
  ManualBoltHeatObservation,
  Shift,
  SourceHealthItem,
} from '@/types/domain';

const zoneIdSchema = z.enum(ALL_ZONE_IDS as [ZoneId, ...ZoneId[]]);

const recommendationRequestSchema = z.object({
  driverLocation: z
    .object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
    })
    .nullable()
    .optional(),
  manualZoneId: zoneIdSchema.optional(),
  boltHeatObservations: z
    .array(
      z.object({
        id: z.string(),
        zoneId: zoneIdSchema,
        level: z.enum(['none', 'normal', 'busy', 'very_busy']),
        timestamp: z.string(),
      })
    )
    .optional(),
  shifts: z
    .array(
      z
        .object({
          id: z.string(),
          startTime: z.string(),
          onlineDurationMinutes: z.number().min(0),
          passengerFares: z.number().min(0),
          tips: z.number().min(0),
          tripsCount: z.number().min(0),
          primaryZoneId: zoneIdSchema,
        })
        .passthrough()
    )
    .optional(),
  hysteresisState: z
    .object({
      lockedZoneId: zoneIdSchema.nullable().optional(),
      lockedAt: z.string().nullable().optional(),
    })
    .passthrough()
    .nullable()
    .optional(),
  hysteresisThreshold: z.number().min(0).max(50).optional(),
  passengerExitLag: z.number().min(0).max(120).optional(),
});

export async function POST(request: NextRequest) {
  try {
    const rawBody = await request.json().catch(() => ({}));
    const parsed = recommendationRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid recommendation payload', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const body = parsed.data;
    const driverLocation: Coordinates | null = body.driverLocation ?? null;
    const manualZoneId: ZoneId | undefined = body.manualZoneId;
    const boltHeatObservations: ManualBoltHeatObservation[] = body.boltHeatObservations ?? [];
    const shifts: Shift[] = (body.shifts as Shift[] | undefined) ?? [];
    const hysteresisState: HysteresisState | null = (body.hysteresisState as HysteresisState | null | undefined) ?? null;
    const hysteresisThreshold: number = body.hysteresisThreshold ?? 6;
    const passengerExitLag: number = body.passengerExitLag ?? 25;

    // Fetch live adapters concurrently with error shielding
    const [weatherRes, trafficRes, airportRes, cruiseRes, eventsRes] = await Promise.all([
      fetchMaltaWeather(),
      fetchMaltaTraffic(),
      fetchMaltaAirportData(passengerExitLag),
      fetchVallettaCruiseData(),
      fetchMaltaEvents(),
    ]);

    // Aggregate source health
    const sourceHealth: SourceHealthItem[] = [
      {
        name: 'gps',
        label: 'Driver Device Location',
        status: driverLocation ? 'healthy' : 'permission_denied',
        lastAttemptedFetch: new Date().toISOString(),
        errorSummary: driverLocation ? undefined : 'Using manual zone selection fallback',
      },
      weatherRes.health,
      trafficRes.health,
      airportRes.health,
      cruiseRes.health,
      eventsRes.health,
      {
        name: 'driver_history',
        label: 'Personal Shift History',
        status: 'healthy',
        ageSeconds: 0,
      },
      {
        name: 'bolt_heat',
        label: 'Manual Bolt Heat Signal',
        status: boltHeatObservations.length > 0 ? 'healthy' : 'unavailable',
        ageSeconds:
          boltHeatObservations.length > 0
            ? Math.floor((Date.now() - new Date(boltHeatObservations[0].timestamp).getTime()) / 1000)
            : undefined,
      },
    ];

    // Score all zones
    const rankedZones = scoreAllZones({
      driverLocation,
      manualZoneId,
      weather: weatherRes.data,
      traffic: trafficRes.data,
      airport: airportRes.data,
      cruise: cruiseRes.data,
      events: eventsRes.data,
      boltHeatObservations,
      shifts,
      currentTime: new Date(),
    });

    // Apply hysteresis to lock in recommendation stability
    const hysteresisResult = applyRecommendationHysteresis(
      rankedZones,
      hysteresisState,
      hysteresisThreshold
    );

    return NextResponse.json({
      bestZone: hysteresisResult.effectiveBestZone,
      rankedZones,
      generatedAt: new Date().toISOString(),
      driverPosition: driverLocation,
      usingManualLocation: !driverLocation,
      isHysteresisLocked: hysteresisResult.isHysteresisActive,
      lockedZoneId: hysteresisResult.isHysteresisActive
        ? hysteresisResult.effectiveBestZone.zoneId
        : undefined,
      switchReason: hysteresisResult.switchReason,
      updatedHysteresisState: hysteresisResult.updatedState,
      sourceHealth,
      liveData: {
        weather: weatherRes.data,
        traffic: trafficRes.data,
        airport: airportRes.data,
        cruise: cruiseRes.data,
        events: eventsRes.data,
      },
    });
  } catch (error: unknown) {
    console.error('API /api/live/recommendation error:', error);
    return NextResponse.json(
      { error: 'Failed to generate recommendation', details: String(error) },
      { status: 500 }
    );
  }
}

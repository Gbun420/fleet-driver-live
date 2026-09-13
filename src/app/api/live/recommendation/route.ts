import { NextRequest, NextResponse } from 'next/server';
import { fetchMaltaWeather } from '@/lib/adapters/weather';
import { fetchMaltaTraffic } from '@/lib/adapters/traffic';
import { fetchMaltaAirportData } from '@/lib/adapters/airport';
import { fetchMaltaEvents } from '@/lib/adapters/events';
import { scoreAllZones } from '@/lib/engine/scoring';
import { applyRecommendationHysteresis, HysteresisState } from '@/lib/engine/hysteresis';
import {
  Coordinates,
  ZoneId,
  ManualBoltHeatObservation,
  Shift,
  SourceHealthItem,
} from '@/types/domain';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const driverLocation: Coordinates | null = body.driverLocation || null;
    const manualZoneId: ZoneId | undefined = body.manualZoneId || undefined;
    const boltHeatObservations: ManualBoltHeatObservation[] = Array.isArray(body.boltHeatObservations)
      ? body.boltHeatObservations
      : [];
    const shifts: Shift[] = Array.isArray(body.shifts) ? body.shifts : [];
    const hysteresisState: HysteresisState | null = body.hysteresisState || null;
    const hysteresisThreshold: number = typeof body.hysteresisThreshold === 'number' ? body.hysteresisThreshold : 6;
    const passengerExitLag: number = typeof body.passengerExitLag === 'number' ? body.passengerExitLag : 25;

    // Fetch live adapters concurrently with error shielding
    const [weatherRes, trafficRes, airportRes, eventsRes] = await Promise.all([
      fetchMaltaWeather(),
      fetchMaltaTraffic(),
      fetchMaltaAirportData(passengerExitLag),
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
        ageSeconds: boltHeatObservations.length > 0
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
    });
  } catch (error: unknown) {
    console.error('API /api/live/recommendation error:', error);
    return NextResponse.json(
      { error: 'Failed to generate recommendation', details: String(error) },
      { status: 500 }
    );
  }
}

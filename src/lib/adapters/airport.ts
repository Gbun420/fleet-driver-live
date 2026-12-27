import { AirportData, FlightArrival, SourceHealthItem } from '@/types/domain';
import { serverCache } from './cache';
import { CACHE_TTL_AIRPORT_SECONDS } from '@/config/constants';

const CACHE_KEY = 'live_airport_malta';
const STALE_TOLERANCE_SECONDS = 900; // 15 minutes

/**
 * Computes the Airport Pressure Index (0 - 100) based on upcoming arrivals,
 * passenger exit lag (15-35 minutes), and arrival clustering.
 */
export function calculateAirportPressureIndex(
  flights: FlightArrival[],
  now: Date = new Date(),
  passengerExitLagMinutes: number = 25
): {
  arrivalsNext30Min: number;
  arrivalsNext60Min: number;
  arrivalsNext90Min: number;
  recentLandedPassengersExitingNow: number;
  pressureIndex: number;
} {
  const nowMs = now.getTime();
  const exitLagMs = passengerExitLagMinutes * 60 * 1000;

  let next30 = 0;
  let next60 = 0;
  let next90 = 0;
  let exitingNow = 0;

  for (const flight of flights) {
    if (flight.status === 'cancelled') continue;

    const arrivalTimeStr = flight.actualArrival || flight.estimatedArrival || flight.scheduledArrival;
    const arrivalMs = new Date(arrivalTimeStr).getTime();
    if (isNaN(arrivalMs)) continue;

    const diffMinutes = (arrivalMs - nowMs) / (60 * 1000);

    // Recently landed flights where passengers are deboarding / collecting baggage
    const exitStartMs = arrivalMs + exitLagMs - 10 * 60 * 1000;
    const exitEndMs = arrivalMs + exitLagMs + 20 * 60 * 1000;
    if (nowMs >= exitStartMs && nowMs <= exitEndMs) {
      exitingNow++;
    }

    // Future scheduled/estimated arrivals
    if (diffMinutes >= 0 && diffMinutes <= 30) {
      next30++;
    }
    if (diffMinutes >= 0 && diffMinutes <= 60) {
      next60++;
    }
    if (diffMinutes >= 0 && diffMinutes <= 90) {
      next90++;
    }
  }

  // Clustered arrivals score calculation:
  // Flights exiting now: weight 20 pts per flight (max 40)
  // Flights in next 30 min: weight 15 pts per flight (max 35)
  // Flights in 31-60 min: weight 8 pts per flight (max 25)
  // Cluster bonus if >= 3 flights arrive within 45 minutes
  const clusterBonus = next30 >= 2 || (next60 >= 4) ? 12 : 0;
  const rawScore = (exitingNow * 20) + (next30 * 15) + ((next60 - next30) * 8) + clusterBonus;
  const pressureIndex = Math.min(100, Math.round(rawScore));

  return {
    arrivalsNext30Min: next30,
    arrivalsNext60Min: next60,
    arrivalsNext90Min: next90,
    recentLandedPassengersExitingNow: exitingNow,
    pressureIndex,
  };
}

export async function fetchMaltaAirportData(
  passengerExitLagMinutes: number = 25
): Promise<{
  data: AirportData;
  health: SourceHealthItem;
}> {
  const startTime = Date.now();
  const cached = serverCache.get<AirportData>(CACHE_KEY);

  if (cached.isFresh && cached.data) {
    return {
      data: cached.data,
      health: {
        name: 'airport',
        label: 'Malta Airport (MIA) Arrivals',
        status: 'healthy',
        lastSuccessfulFetch: cached.fetchedAt,
        lastAttemptedFetch: new Date().toISOString(),
        ageSeconds: cached.fetchedAt ? Math.floor((Date.now() - new Date(cached.fetchedAt).getTime()) / 1000) : 0,
        latencyMs: 1,
      },
    };
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);

    // Official Malta International Airport public arrivals page / API
    const response = await fetch('https://www.maltairport.com/wp-json/fl/v1/flights?type=arrivals', {
      signal: controller.signal,
      headers: {
        'User-Agent': 'FleetDriverLive/1.0 (Malta Driver Decision Support; +https://github.com)',
        'Accept': 'application/json, text/html, */*',
      },
      next: { revalidate: CACHE_TTL_AIRPORT_SECONDS },
    }).catch(() => null);
    clearTimeout(timeout);

    let flights: FlightArrival[] = [];
    let isLiveFeed = false;

    if (response && response.ok) {
      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const json = await response.json();
        const rawFlights = Array.isArray(json) ? json : (json?.data || json?.flights || []);
        
        flights = rawFlights.map((f: Record<string, unknown>) => {
          const flightNum = String(f.flight_number || f.flight || f.code || 'KM000');
          const origin = String(f.origin || f.from || f.airport || 'Unknown');
          const schedTime = String(f.scheduled || f.time || f.scheduled_time || new Date().toISOString());
          const estTime = f.estimated ? String(f.estimated) : undefined;
          const actTime = f.actual ? String(f.actual) : undefined;
          const statusRaw = String(f.status || 'scheduled').toLowerCase();
          
          let status: FlightArrival['status'] = 'scheduled';
          if (statusRaw.includes('land') || statusRaw.includes('arrived')) status = 'landed';
          else if (statusRaw.includes('delay')) status = 'delayed';
          else if (statusRaw.includes('cancel')) status = 'cancelled';
          else if (statusRaw.includes('active') || statusRaw.includes('airborne')) status = 'active';

          return {
            flightNumber: flightNum,
            origin,
            scheduledArrival: schedTime,
            estimatedArrival: estTime,
            actualArrival: actTime,
            status,
          };
        });
        isLiveFeed = true;
      }
    }

    const now = new Date();
    const nowMs = now.getTime();
    // Sort by arrival time ascending and keep recent (-90m) through upcoming (+8h) flights
    const sortedFlights = flights
      .filter((f) => {
        const ts = new Date(f.actualArrival || f.estimatedArrival || f.scheduledArrival).getTime();
        if (isNaN(ts)) return false;
        const diffMin = (ts - nowMs) / 60000;
        return diffMin >= -90 && diffMin <= 480;
      })
      .sort((a, b) => {
        const ta = new Date(a.actualArrival || a.estimatedArrival || a.scheduledArrival).getTime();
        const tb = new Date(b.actualArrival || b.estimatedArrival || b.scheduledArrival).getTime();
        return ta - tb;
      });

    const metrics = calculateAirportPressureIndex(sortedFlights.length > 0 ? sortedFlights : flights, now, passengerExitLagMinutes);

    if (flights.length === 0) {
      // If remote official endpoint changed or is temporarily down
      if (cached.data) {
        return {
          data: {
            ...cached.data,
            status: 'stale',
          },
          health: {
            name: 'airport',
            label: 'Malta Airport (MIA) Arrivals',
            status: 'stale',
            lastSuccessfulFetch: cached.fetchedAt,
            lastAttemptedFetch: now.toISOString(),
            ageSeconds: cached.fetchedAt ? Math.floor((Date.now() - new Date(cached.fetchedAt).getTime()) / 1000) : 0,
            isFallback: true,
            errorSummary: 'Remote MIA arrivals feed returned 0 parseable flights; using cached records',
          },
        };
      }

      // No fake flights! Explicitly return unavailable
      return {
        data: {
          status: 'unavailable',
          arrivalsNext30Min: 0,
          arrivalsNext60Min: 0,
          arrivalsNext90Min: 0,
          recentLandedPassengersExitingNow: 0,
          pressureIndex: 0,
          flights: [],
          fetchedAt: now.toISOString(),
          source: 'Malta Airport (MIA) Arrivals (Unavailable)',
        },
        health: {
          name: 'airport',
          label: 'Malta Airport (MIA) Arrivals',
          status: 'unavailable',
          lastAttemptedFetch: now.toISOString(),
          errorSummary: 'Live MIA arrivals data temporarily unreachable',
        },
      };
    }

    const fetchedAt = now.toISOString();
    const airportData: AirportData = {
      status: isLiveFeed ? 'live' : 'scheduled',
      ...metrics,
      flights: (sortedFlights.length > 0 ? sortedFlights : flights).slice(0, 25), // retain top upcoming/recent flights
      fetchedAt,
      source: isLiveFeed ? 'Malta Airport (MIA) Live Feed' : 'Malta Airport (MIA) Scheduled Feed',
    };

    serverCache.set(CACHE_KEY, airportData, CACHE_TTL_AIRPORT_SECONDS, STALE_TOLERANCE_SECONDS);

    return {
      data: airportData,
      health: {
        name: 'airport',
        label: 'Malta Airport (MIA) Arrivals',
        status: 'healthy',
        lastSuccessfulFetch: fetchedAt,
        lastAttemptedFetch: fetchedAt,
        ageSeconds: 0,
        latencyMs: Date.now() - startTime,
      },
    };
  } catch (error: unknown) {
    const errorMsg = error instanceof Error ? error.message : 'Airport feed error';
    console.warn('[Airport Adapter] Error:', errorMsg);

    if (cached.data) {
      return {
        data: {
          ...cached.data,
          status: 'stale',
        },
        health: {
          name: 'airport',
          label: 'Malta Airport (MIA) Arrivals',
          status: 'stale',
          lastSuccessfulFetch: cached.fetchedAt,
          lastAttemptedFetch: new Date().toISOString(),
          ageSeconds: cached.fetchedAt ? Math.floor((Date.now() - new Date(cached.fetchedAt).getTime()) / 1000) : 0,
          errorSummary: errorMsg,
          isFallback: true,
        },
      };
    }

    return {
      data: {
        status: 'unavailable',
        arrivalsNext30Min: 0,
        arrivalsNext60Min: 0,
        arrivalsNext90Min: 0,
        recentLandedPassengersExitingNow: 0,
        pressureIndex: 0,
        flights: [],
        fetchedAt: new Date().toISOString(),
        source: 'Malta Airport (MIA) Arrivals (Unavailable)',
      },
      health: {
        name: 'airport',
        label: 'Malta Airport (MIA) Arrivals',
        status: 'unavailable',
        lastAttemptedFetch: new Date().toISOString(),
        errorSummary: errorMsg,
      },
    };
  }
}

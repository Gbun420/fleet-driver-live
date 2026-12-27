import { CruiseArrival, CruiseData, SourceHealthItem } from '@/types/domain';
import { serverCache } from './cache';
import { CACHE_TTL_CRUISE_SECONDS } from '@/config/constants';

const CACHE_KEY = 'live_cruise_valletta';
const STALE_TOLERANCE_SECONDS = 3600; // 1 hour

/**
 * Computes the Valletta Cruise Port Pressure Index (0 - 100) based on ships
 * currently disembarking (0 to +120 min after berthing), berthed in port, or
 * arriving within the next 4 hours.
 */
export function calculateCruisePressureIndex(
  arrivals: CruiseArrival[],
  now: Date = new Date()
): {
  shipsInPortNow: number;
  disembarkingNow: number;
  arrivingNext4Hours: number;
  estimatedPassengersInWindow: number;
  pressureIndex: number;
} {
  const nowMs = now.getTime();
  let shipsInPortNow = 0;
  let disembarkingNow = 0;
  let arrivingNext4Hours = 0;
  let estimatedPassengersInWindow = 0;
  let rawScore = 0;

  for (const call of arrivals) {
    if (call.status === 'cancelled' || call.status === 'departed') continue;

    const arrivalMs = new Date(call.arrivalTime).getTime();
    if (isNaN(arrivalMs)) continue;

    const departureMs = call.departureTime
      ? new Date(call.departureTime).getTime()
      : arrivalMs + 8 * 60 * 60 * 1000;

    const disembarkEndMs = arrivalMs + 120 * 60 * 1000; // 2-hour disembarkation peak
    const capacity = call.passengerCapacity ?? 1800;

    const isInPort =
      call.status === 'berthed' ||
      call.status === 'disembarking' ||
      (nowMs >= arrivalMs - 15 * 60 * 1000 && nowMs <= departureMs);

    const isDisembarking =
      call.status === 'disembarking' ||
      (nowMs >= arrivalMs && nowMs <= disembarkEndMs);

    const diffHours = (arrivalMs - nowMs) / (60 * 60 * 1000);
    const isArrivingSoon = diffHours > 0 && diffHours <= 4;

    if (isDisembarking) {
      disembarkingNow++;
      shipsInPortNow++;
      estimatedPassengersInWindow += Math.round(capacity * 0.45);
      rawScore += capacity >= 2500 ? 45 : capacity >= 1000 ? 35 : 25;
    } else if (isInPort) {
      shipsInPortNow++;
      estimatedPassengersInWindow += Math.round(capacity * 0.2);
      rawScore += 18;
    } else if (isArrivingSoon) {
      arrivingNext4Hours++;
      estimatedPassengersInWindow += Math.round(capacity * 0.25);
      rawScore += 12;
    }
  }

  return {
    shipsInPortNow,
    disembarkingNow,
    arrivingNext4Hours,
    estimatedPassengersInWindow,
    pressureIndex: Math.min(100, Math.round(rawScore)),
  };
}

function parseCruiseScheduleHtml(html: string, referenceNow: Date): CruiseArrival[] {
  const arrivals: CruiseArrival[] = [];
  // Match HTML table rows that look like cruise schedule entries
  const rowRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  let rowMatch: RegExpExecArray | null;
  let idx = 0;

  while ((rowMatch = rowRegex.exec(html)) !== null && arrivals.length < 25) {
    const rowHtml = rowMatch[1];
    const cellRegex = /<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi;
    const cells: string[] = [];
    let cellMatch: RegExpExecArray | null;
    while ((cellMatch = cellRegex.exec(rowHtml)) !== null) {
      const text = cellMatch[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      if (text) cells.push(text);
    }

    if (cells.length < 2) continue;

    // Look for a date/time pattern in any cell
    const isoOrDateCell = cells.find((c) => /\d{4}-\d{2}-\d{2}|\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}/.test(c));
    if (!isoOrDateCell) continue;

    const parsedDate = new Date(isoOrDateCell);
    if (isNaN(parsedDate.getTime())) continue;

    // Only keep calls within -12h to +7d of referenceNow
    const diffHours = (parsedDate.getTime() - referenceNow.getTime()) / (60 * 60 * 1000);
    if (diffHours < -12 || diffHours > 168) continue;

    idx++;
    const vesselName = cells.find((c) => c !== isoOrDateCell && c.length > 2 && !/^\d+$/.test(c)) || 'Cruise Vessel';
    const berthCell = cells.find((c) => /pinto|boiler|quay|wharf|deep water/i.test(c));

    arrivals.push({
      id: `vcp-${idx}-${parsedDate.getTime()}`,
      vesselName,
      berth: berthCell || 'Valletta Waterfront / Pinto Wharf',
      arrivalTime: parsedDate.toISOString(),
      status: diffHours <= 0 && diffHours >= -2 ? 'disembarking' : diffHours < 0 ? 'berthed' : 'scheduled',
    });
  }

  return arrivals;
}

export async function fetchVallettaCruiseData(): Promise<{
  data: CruiseData;
  health: SourceHealthItem;
}> {
  const startTime = Date.now();
  const cached = serverCache.get<CruiseData>(CACHE_KEY);

  if (cached.isFresh && cached.data) {
    return {
      data: cached.data,
      health: {
        name: 'cruise',
        label: 'Valletta Cruise Port Arrivals',
        status: 'healthy',
        lastSuccessfulFetch: cached.fetchedAt,
        lastAttemptedFetch: new Date().toISOString(),
        ageSeconds: cached.fetchedAt
          ? Math.floor((Date.now() - new Date(cached.fetchedAt).getTime()) / 1000)
          : 0,
        latencyMs: 1,
      },
    };
  }

  const now = new Date();
  const nowIso = now.toISOString();

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);

    const response = await fetch('https://www.vallettacruiseport.com/cruise-schedule', {
      signal: controller.signal,
      headers: {
        'User-Agent': 'FleetDriverLive/1.0 (Malta Driver Decision Support; +https://github.com)',
        Accept: 'application/json, text/html, */*',
      },
      next: { revalidate: CACHE_TTL_CRUISE_SECONDS },
    }).catch(() => null);
    clearTimeout(timeout);

    let arrivals: CruiseArrival[] = [];

    if (response && response.ok) {
      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const json = await response.json().catch(() => null);
        const rawList = Array.isArray(json) ? json : json?.data || json?.arrivals || [];
        if (Array.isArray(rawList)) {
          arrivals = rawList
            .map((item: Record<string, unknown>, i: number): CruiseArrival | null => {
              const vesselName = String(item.vessel || item.ship || item.name || '').trim();
              const arrivalStr = String(item.arrival || item.arrivalTime || item.eta || '').trim();
              if (!vesselName || !arrivalStr) return null;
              const arrivalMs = new Date(arrivalStr).getTime();
              if (isNaN(arrivalMs)) return null;

              return {
                id: String(item.id || `vcp-${i}-${arrivalMs}`),
                vesselName,
                cruiseLine: item.cruiseLine ? String(item.cruiseLine) : undefined,
                berth: item.berth ? String(item.berth) : 'Valletta Waterfront / Pinto Wharf',
                arrivalTime: new Date(arrivalMs).toISOString(),
                departureTime: item.departure ? String(item.departure) : undefined,
                passengerCapacity: typeof item.capacity === 'number' ? item.capacity : undefined,
                status: 'scheduled',
              };
            })
            .filter((x): x is CruiseArrival => x !== null);
        }
      } else {
        const html = await response.text();
        arrivals = parseCruiseScheduleHtml(html, now);
      }
    }

    if (arrivals.length === 0) {
      if (cached.data) {
        return {
          data: {
            ...cached.data,
            status: 'stale',
          },
          health: {
            name: 'cruise',
            label: 'Valletta Cruise Port Arrivals',
            status: 'stale',
            lastSuccessfulFetch: cached.fetchedAt,
            lastAttemptedFetch: nowIso,
            ageSeconds: cached.fetchedAt
              ? Math.floor((Date.now() - new Date(cached.fetchedAt).getTime()) / 1000)
              : 0,
            isFallback: true,
            errorSummary: 'Valletta Cruise Port schedule returned 0 parseable calls; using stale cache',
          },
        };
      }

      // Honest unavailable fallback — never fabricate cruise ship calls
      return {
        data: {
          status: 'unavailable',
          shipsInPortNow: 0,
          disembarkingNow: 0,
          arrivingNext4Hours: 0,
          estimatedPassengersInWindow: 0,
          pressureIndex: 0,
          arrivals: [],
          fetchedAt: nowIso,
          source: 'Valletta Cruise Port (Unavailable)',
        },
        health: {
          name: 'cruise',
          label: 'Valletta Cruise Port Arrivals',
          status: 'unavailable',
          lastAttemptedFetch: nowIso,
          errorSummary: 'Valletta Cruise Port live schedule temporarily unreachable',
        },
      };
    }

    arrivals.sort((a, b) => new Date(a.arrivalTime).getTime() - new Date(b.arrivalTime).getTime());
    const metrics = calculateCruisePressureIndex(arrivals, now);
    const cruiseData: CruiseData = {
      status: 'live',
      ...metrics,
      arrivals: arrivals.slice(0, 20),
      fetchedAt: nowIso,
      source: 'Valletta Cruise Port Schedule',
    };

    serverCache.set(CACHE_KEY, cruiseData, CACHE_TTL_CRUISE_SECONDS, STALE_TOLERANCE_SECONDS);

    return {
      data: cruiseData,
      health: {
        name: 'cruise',
        label: 'Valletta Cruise Port Arrivals',
        status: 'healthy',
        lastSuccessfulFetch: nowIso,
        lastAttemptedFetch: nowIso,
        ageSeconds: 0,
        latencyMs: Date.now() - startTime,
      },
    };
  } catch (error: unknown) {
    const errorMsg = error instanceof Error ? error.message : 'Cruise feed error';
    console.warn('[Cruise Adapter] Error:', errorMsg);

    if (cached.data) {
      return {
        data: {
          ...cached.data,
          status: 'stale',
        },
        health: {
          name: 'cruise',
          label: 'Valletta Cruise Port Arrivals',
          status: 'stale',
          lastSuccessfulFetch: cached.fetchedAt,
          lastAttemptedFetch: nowIso,
          ageSeconds: cached.fetchedAt
            ? Math.floor((Date.now() - new Date(cached.fetchedAt).getTime()) / 1000)
            : 0,
          isFallback: true,
          errorSummary: errorMsg,
        },
      };
    }

    return {
      data: {
        status: 'unavailable',
        shipsInPortNow: 0,
        disembarkingNow: 0,
        arrivingNext4Hours: 0,
        estimatedPassengersInWindow: 0,
        pressureIndex: 0,
        arrivals: [],
        fetchedAt: nowIso,
        source: 'Valletta Cruise Port (Unavailable)',
      },
      health: {
        name: 'cruise',
        label: 'Valletta Cruise Port Arrivals',
        status: 'unavailable',
        lastAttemptedFetch: nowIso,
        errorSummary: errorMsg,
      },
    };
  }
}

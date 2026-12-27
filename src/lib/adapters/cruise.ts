import { parse } from 'date-fns';
import { fromZonedTime } from 'date-fns-tz';
import { CruiseArrival, CruiseData, SourceHealthItem } from '@/types/domain';
import { serverCache } from './cache';
import { CACHE_TTL_CRUISE_SECONDS, MALTA_TIMEZONE } from '@/config/constants';

const CACHE_KEY = 'live_cruise_valletta';
const STALE_TOLERANCE_SECONDS = 3600; // 1 hour
const USER_AGENT =
  'Mozilla/5.0 (compatible; FleetDriverLive/1.0; Malta Driver Decision Support)';
const VCP_SCHEDULE_API =
  'https://vallettacruiseport.com/wp-content/themes/mbcglobalports/includes/api/schedule.php?startIndex=0&site_id=64';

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

function stripMobileTitleAndTags(htmlFragment: string): string {
  return htmlFragment
    .replace(/<div[^>]*mobile-schedule-title[^>]*>[\s\S]*?<\/div>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseVcpDateTime(raw: string): Date | null {
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  // Format: "30 Dec 2026 | 09:00"
  const match = cleaned.match(/(\d{1,2}\s+[A-Za-z]{3}\s+\d{4})\s*\|\s*(\d{1,2}:\d{2})/);
  if (match) {
    const dt = parse(`${match[1]} ${match[2]}`, 'd MMM yyyy HH:mm', new Date());
    if (!isNaN(dt.getTime())) {
      return fromZonedTime(dt, MALTA_TIMEZONE);
    }
  }
  const fallback = new Date(cleaned);
  return isNaN(fallback.getTime()) ? null : fallback;
}

/**
 * Parses Valletta Cruise Port's live schedule.php HTML response.
 * Returns { arrivals, parsedRowCount } so callers can distinguish an empty
 * upcoming window from a broken/changed HTML response.
 */
export function parseVcpScheduleHtml(
  html: string,
  referenceNow: Date = new Date()
): { arrivals: CruiseArrival[]; parsedRowCount: number } {
  const arrivals: CruiseArrival[] = [];
  let parsedRowCount = 0;

  const rowRegex = /<div class="schedule-item-row">([\s\S]*?)<\/div>\s*(?=<div class="schedule-item-row">|<\/div>|$)/gi;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = rowRegex.exec(html)) !== null) {
    const rowHtml = match[1];
    const etaMatch = rowHtml.match(/<div class="eta">([\s\S]*?)<\/div>\s*<div class="etd">/i);
    const etdMatch = rowHtml.match(/<div class="etd">([\s\S]*?)<\/div>\s*<div class="shipname">/i);
    const shipMatch = rowHtml.match(/<div class="shipname">([\s\S]*?)<\/div>/i);
    const lineMatch = rowHtml.match(/<div class="cruiseline">([\s\S]*?)<\/div>/i);
    const callTypeMatch = rowHtml.match(/<div class="call-type">([\s\S]*?)<\/div>/i);

    if (!etaMatch || !shipMatch) continue;

    const etaDate = parseVcpDateTime(stripMobileTitleAndTags(etaMatch[1]));
    const vesselName = stripMobileTitleAndTags(shipMatch[1]);
    if (!etaDate || !vesselName) continue;

    parsedRowCount++;

    const diffHours = (etaDate.getTime() - referenceNow.getTime()) / (60 * 60 * 1000);
    // Retain calls from -12h through +14 days
    if (diffHours < -12 || diffHours > 336) continue;

    const etdDate = etdMatch ? parseVcpDateTime(stripMobileTitleAndTags(etdMatch[1])) : null;
    const cruiseLine = lineMatch ? stripMobileTitleAndTags(lineMatch[1]) : undefined;
    const callType = callTypeMatch ? stripMobileTitleAndTags(callTypeMatch[1]) : '';

    let status: CruiseArrival['status'] = 'scheduled';
    if (etdDate && referenceNow.getTime() > etdDate.getTime()) {
      status = 'departed';
    } else if (diffHours <= 0 && diffHours >= -2) {
      status = 'disembarking';
    } else if (diffHours < 0) {
      status = 'berthed';
    }

    idx++;
    arrivals.push({
      id: `vcp-${idx}-${etaDate.getTime()}`,
      vesselName,
      cruiseLine: cruiseLine || undefined,
      berth: callType
        ? `Valletta Waterfront / Pinto Wharf (${callType})`
        : 'Valletta Waterfront / Pinto Wharf',
      arrivalTime: etaDate.toISOString(),
      departureTime: etdDate ? etdDate.toISOString() : undefined,
      status,
    });
  }

  return { arrivals, parsedRowCount };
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
    const timeout = setTimeout(() => controller.abort(), 7000);

    const response = await fetch(VCP_SCHEDULE_API, {
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html, */*',
        Referer: 'https://vallettacruiseport.com/schedule/',
      },
      next: { revalidate: CACHE_TTL_CRUISE_SECONDS },
    }).catch(() => null);
    clearTimeout(timeout);

    let arrivals: CruiseArrival[] = [];
    let parsedRowCount = 0;

    if (response && response.ok) {
      const html = await response.text();
      const parsed = parseVcpScheduleHtml(html, now);
      arrivals = parsed.arrivals;
      parsedRowCount = parsed.parsedRowCount;
    }

    if (parsedRowCount === 0) {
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
      source: 'Valletta Cruise Port Live Schedule',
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

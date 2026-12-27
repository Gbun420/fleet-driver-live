import { fromZonedTime } from 'date-fns-tz';
import { AirportData, FlightArrival, SourceHealthItem } from '@/types/domain';
import { serverCache } from './cache';
import { CACHE_TTL_AIRPORT_SECONDS, MALTA_TIMEZONE } from '@/config/constants';

const CACHE_KEY = 'live_airport_malta';
const STALE_TOLERANCE_SECONDS = 900; // 15 minutes
const USER_AGENT =
  'Mozilla/5.0 (compatible; FleetDriverLive/1.0; Malta Driver Decision Support)';

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

function maltaLocalToIso(localDateTime: string): string | null {
  const cleaned = localDateTime.trim().replace(' ', 'T');
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(cleaned)) {
    const parsed = new Date(localDateTime);
    return isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }
  const normalized = cleaned.length === 16 ? `${cleaned}:00` : cleaned;
  try {
    return fromZonedTime(normalized, MALTA_TIMEZONE).toISOString();
  } catch {
    return null;
  }
}

function parseTimeOnDate(datePrefix: string, hhmm: string): string | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datePrefix)) return undefined;
  const iso = maltaLocalToIso(`${datePrefix}T${hhmm}:00`);
  return iso ?? undefined;
}

/**
 * Parses Malta International Airport (maltairport.com/flights/arrivals/) SSR HTML.
 * Extracts the structured JSON embedded in each flight row's toggleSaveFlight handler.
 */
export function parseMiaArrivalsHtml(html: string): FlightArrival[] {
  const flights: FlightArrival[] = [];
  const seen = new Set<string>();

  const jsonAttrRegex = /toggleSaveFlight\(JSON\.parse\('([\s\S]*?)'\s*\|\|\s*'\[\]'\)\)/g;
  let match: RegExpExecArray | null;

  while ((match = jsonAttrRegex.exec(html)) !== null) {
    try {
      const decoded = decodeHtmlEntities(match[1]).replace(/\\\//g, '/');
      const raw = JSON.parse(decoded) as Record<string, unknown>;

      const flightNumber = String(raw.flight || '').trim();
      const origin = decodeHtmlEntities(String(raw.destination || raw.origin || 'Unknown'));
      const rawDateTime = String(raw.date_time || '').trim();
      if (!flightNumber || !rawDateTime) continue;

      const scheduledArrival = maltaLocalToIso(rawDateTime);
      if (!scheduledArrival) continue;

      const datePrefix = rawDateTime.slice(0, 10);
      const statusText = decodeHtmlEntities(String(raw.status || 'Scheduled'));
      const statusLower = statusText.toLowerCase();

      let status: FlightArrival['status'] = 'scheduled';
      let actualArrival: string | undefined;
      let estimatedArrival: string | undefined;

      const timeMatch = statusText.match(/(\d{1,2}:\d{2})/);
      const extractedTime = timeMatch
        ? timeMatch[1].padStart(5, '0')
        : undefined;

      if (statusLower.includes('land') || statusLower.includes('arrived')) {
        status = 'landed';
        if (extractedTime) {
          actualArrival = parseTimeOnDate(datePrefix, extractedTime);
        }
      } else if (statusLower.includes('cancel')) {
        status = 'cancelled';
      } else if (statusLower.includes('delay')) {
        status = 'delayed';
        if (extractedTime) {
          estimatedArrival = parseTimeOnDate(datePrefix, extractedTime);
        }
      } else if (
        statusLower.includes('est') ||
        statusLower.includes('expect') ||
        statusLower.includes('airborne') ||
        statusLower.includes('approach')
      ) {
        status = 'active';
        if (extractedTime) {
          estimatedArrival = parseTimeOnDate(datePrefix, extractedTime);
        }
      }

      const effectiveIso = actualArrival || estimatedArrival;
      let delayMinutes: number | undefined;
      if (effectiveIso) {
        const diff = Math.round(
          (new Date(effectiveIso).getTime() - new Date(scheduledArrival).getTime()) / 60000
        );
        if (diff > 5) {
          delayMinutes = diff;
          if (status === 'active') status = 'delayed';
        }
      }

      const dedupeKey = `${flightNumber}-${scheduledArrival}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      flights.push({
        flightNumber,
        origin,
        scheduledArrival,
        estimatedArrival,
        actualArrival,
        status,
        delayMinutes,
      });
    } catch {
      // Skip malformed row payload
    }
  }

  return flights;
}

/**
 * Fallback live signal from OpenSky Network ADS-B states over Malta (LMML).
 */
async function fetchOpenSkyMaltaFallback(now: Date): Promise<FlightArrival[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(
      'https://opensky-network.org/api/states/all?lamin=35.75&lomin=14.15&lamax=36.12&lomax=14.62',
      {
        signal: controller.signal,
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'application/json',
        },
        next: { revalidate: CACHE_TTL_AIRPORT_SECONDS },
      }
    );
    if (!res.ok) return [];
    const json = (await res.json()) as { states?: unknown[][] };
    if (!Array.isArray(json?.states)) return [];

    const nowIso = now.toISOString();
    const flights: FlightArrival[] = [];
    for (const st of json.states) {
      if (!Array.isArray(st) || st.length < 12) continue;
      const callsign = String(st[1] || st[0] || '').trim();
      const country = String(st[2] || 'Unknown').trim();
      const baroAlt = typeof st[7] === 'number' ? st[7] : null;
      const onGround = Boolean(st[8]);
      const verticalRate = typeof st[11] === 'number' ? st[11] : 0;

      // Only include aircraft on ground at LMML or descending below 3500m
      if (!onGround && (baroAlt === null || baroAlt > 3500 || verticalRate > 1.5)) {
        continue;
      }
      if (!callsign) continue;

      flights.push({
        flightNumber: callsign,
        origin: `${country} (ADS-B)`,
        scheduledArrival: nowIso,
        actualArrival: onGround ? nowIso : undefined,
        estimatedArrival: onGround ? undefined : new Date(now.getTime() + 10 * 60000).toISOString(),
        status: onGround ? 'landed' : 'active',
      });
    }
    return flights;
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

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

    const exitStartMs = arrivalMs + exitLagMs - 10 * 60 * 1000;
    const exitEndMs = arrivalMs + exitLagMs + 20 * 60 * 1000;
    if (nowMs >= exitStartMs && nowMs <= exitEndMs) {
      exitingNow++;
    }

    if (diffMinutes >= 0 && diffMinutes <= 30) next30++;
    if (diffMinutes >= 0 && diffMinutes <= 60) next60++;
    if (diffMinutes >= 0 && diffMinutes <= 90) next90++;
  }

  const clusterBonus = next30 >= 2 || next60 >= 4 ? 12 : 0;
  const rawScore = exitingNow * 20 + next30 * 15 + (next60 - next30) * 8 + clusterBonus;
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

    const response = await fetch('https://maltairport.com/flights/arrivals/', {
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml,*/*',
      },
      next: { revalidate: CACHE_TTL_AIRPORT_SECONDS },
    }).catch(() => null);
    clearTimeout(timeout);

    let flights: FlightArrival[] = [];
    let sourceLabel = 'Malta Airport (MIA) Live Feed';

    if (response && response.ok) {
      const html = await response.text();
      flights = parseMiaArrivalsHtml(html);
    }

    if (flights.length === 0) {
      const openSkyFlights = await fetchOpenSkyMaltaFallback(now);
      if (openSkyFlights.length > 0) {
        flights = openSkyFlights;
        sourceLabel = 'OpenSky Network LMML Live ADS-B';
      }
    }

    if (flights.length === 0) {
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
            lastAttemptedFetch: nowIso,
            ageSeconds: cached.fetchedAt
              ? Math.floor((Date.now() - new Date(cached.fetchedAt).getTime()) / 1000)
              : 0,
            isFallback: true,
            errorSummary: 'Remote MIA arrivals feed returned 0 parseable flights; using cached records',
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
          fetchedAt: nowIso,
          source: 'Malta Airport (MIA) Arrivals (Unavailable)',
        },
        health: {
          name: 'airport',
          label: 'Malta Airport (MIA) Arrivals',
          status: 'unavailable',
          lastAttemptedFetch: nowIso,
          errorSummary: 'Live MIA arrivals data temporarily unreachable',
        },
      };
    }

    const nowMs = now.getTime();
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

    const activeList = sortedFlights.length > 0 ? sortedFlights : flights;
    const metrics = calculateAirportPressureIndex(activeList, now, passengerExitLagMinutes);

    const airportData: AirportData = {
      status: 'live',
      ...metrics,
      flights: activeList.slice(0, 25),
      fetchedAt: nowIso,
      source: sourceLabel,
    };

    serverCache.set(CACHE_KEY, airportData, CACHE_TTL_AIRPORT_SECONDS, STALE_TOLERANCE_SECONDS);

    return {
      data: airportData,
      health: {
        name: 'airport',
        label: 'Malta Airport (MIA) Arrivals',
        status: 'healthy',
        lastSuccessfulFetch: nowIso,
        lastAttemptedFetch: nowIso,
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
          lastAttemptedFetch: nowIso,
          ageSeconds: cached.fetchedAt
            ? Math.floor((Date.now() - new Date(cached.fetchedAt).getTime()) / 1000)
            : 0,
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
        fetchedAt: nowIso,
        source: 'Malta Airport (MIA) Arrivals (Unavailable)',
      },
      health: {
        name: 'airport',
        label: 'Malta Airport (MIA) Arrivals',
        status: 'unavailable',
        lastAttemptedFetch: nowIso,
        errorSummary: errorMsg,
      },
    };
  }
}

import { TrafficData, TrafficZoneData, ZoneId, SourceHealthItem } from '@/types/domain';
import { ALL_ZONE_IDS, MALTA_ZONES } from '@/config/zones';
import { serverCache } from './cache';
import { CACHE_TTL_TRAFFIC_SECONDS } from '@/config/constants';

const CACHE_KEY = 'live_traffic_malta';
const STALE_TOLERANCE_SECONDS = 600; // 10 minutes

/**
 * Normalises raw congestion percentage into status category.
 */
export function classifyTrafficCongestion(percent: number): 'free' | 'moderate' | 'congested' | 'severe_gridlock' {
  if (percent < 25) return 'free';
  if (percent < 55) return 'moderate';
  if (percent < 80) return 'congested';
  return 'severe_gridlock';
}

export async function fetchMaltaTraffic(): Promise<{
  data: TrafficData;
  health: SourceHealthItem;
}> {
  const startTime = Date.now();
  const cached = serverCache.get<TrafficData>(CACHE_KEY);

  if (cached.isFresh && cached.data) {
    return {
      data: cached.data,
      health: {
        name: 'traffic',
        label: 'TrafficMalta Public Live',
        status: 'healthy',
        lastSuccessfulFetch: cached.fetchedAt,
        lastAttemptedFetch: new Date().toISOString(),
        ageSeconds: cached.fetchedAt ? Math.floor((Date.now() - new Date(cached.fetchedAt).getTime()) / 1000) : 0,
        latencyMs: 1,
      },
    };
  }

  try {
    // TrafficMalta live public traffic information endpoint or public mirror
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);

    const response = await fetch('https://traffic.transport.gov.mt/public-traffic-status', {
      signal: controller.signal,
      headers: {
        'User-Agent': 'FleetDriverLive/1.0 (Malta Operations; +https://github.com)',
        'Accept': 'application/json, text/html, */*',
      },
      next: { revalidate: CACHE_TTL_TRAFFIC_SECONDS },
    }).catch(() => null);
    clearTimeout(timeout);

    const zonesData = {} as Record<ZoneId, TrafficZoneData>;
    const nowIso = new Date().toISOString();

    if (response && response.ok) {
      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const json = await response.json();
        // Parse JSON format if provided by the portal
        if (Array.isArray(json?.locations)) {
          for (const item of json.locations) {
            const locName = String(item.name || item.locality || '').toLowerCase();
            const congestion = Number(item.congestion ?? item.speedRatio ?? 30);
            for (const zoneId of ALL_ZONE_IDS) {
              const zone = MALTA_ZONES[zoneId];
              const match = zone.aliases.some((a) => locName.includes(a.toLowerCase())) ||
                            zone.name.toLowerCase().includes(locName);
              if (match) {
                zonesData[zoneId] = {
                  zoneId,
                  congestionPercent: Math.min(100, Math.max(0, congestion)),
                  status: classifyTrafficCongestion(congestion),
                  reportedAt: nowIso,
                  incidentNotes: item.incident ? String(item.incident) : undefined,
                };
              }
            }
          }
        }
      } else {
        // Parse HTML body if raw public bulletin table is served
        const htmlLower = (await response.text()).toLowerCase();
        for (const zoneId of ALL_ZONE_IDS) {
          const zone = MALTA_ZONES[zoneId];
          let matchedIdx = -1;
          for (const alias of zone.aliases) {
            const idx = htmlLower.indexOf(alias.toLowerCase());
            if (idx !== -1) {
              matchedIdx = idx;
              break;
            }
          }
          if (matchedIdx === -1) continue;

          // Inspect only the local snippet around the matched zone name/alias
          const snippet = htmlLower.slice(Math.max(0, matchedIdx - 120), matchedIdx + 220);
          let matchedCongestion = 30;
          if (snippet.includes('gridlock') || snippet.includes('closed')) {
            matchedCongestion = 90;
          } else if (snippet.includes('heavy traffic') || snippet.includes('slow moving')) {
            matchedCongestion = 75;
          } else if (snippet.includes('clear') || snippet.includes('normal')) {
            matchedCongestion = 20;
          }

          zonesData[zoneId] = {
            zoneId,
            congestionPercent: matchedCongestion,
            status: classifyTrafficCongestion(matchedCongestion),
            reportedAt: nowIso,
          };
        }
      }
    }

    // Check if we successfully gathered any live zone data
    const hasLiveZoneData = Object.keys(zonesData).length > 0;

    if (!hasLiveZoneData) {
      // If server could not retrieve live updates, check cached fallback
      if (cached.data) {
        return {
          data: {
            ...cached.data,
            status: 'stale',
          },
          health: {
            name: 'traffic',
            label: 'TrafficMalta Public Live',
            status: 'stale',
            lastSuccessfulFetch: cached.fetchedAt,
            lastAttemptedFetch: nowIso,
            ageSeconds: cached.fetchedAt ? Math.floor((Date.now() - new Date(cached.fetchedAt).getTime()) / 1000) : 0,
            isFallback: true,
            errorSummary: 'Remote TrafficMalta portal response did not contain recognizable zone status',
          },
        };
      }

      // No live data and no cache: mark as Unavailable (strictly avoiding fake live data!)
      return {
        data: {
          status: 'unavailable',
          zones: {} as Record<ZoneId, TrafficZoneData>,
          fetchedAt: nowIso,
          source: 'TrafficMalta (Unavailable)',
        },
        health: {
          name: 'traffic',
          label: 'TrafficMalta Public Live',
          status: 'unavailable',
          lastAttemptedFetch: nowIso,
          errorSummary: 'Live TrafficMalta data unreachable or parser layout updated',
        },
      };
    }

    // Fill any missing zones with default free/moderate state
    for (const zoneId of ALL_ZONE_IDS) {
      if (!zonesData[zoneId]) {
        zonesData[zoneId] = {
          zoneId,
          congestionPercent: 20,
          status: 'free',
          reportedAt: nowIso,
        };
      }
    }

    const trafficData: TrafficData = {
      status: 'live',
      zones: zonesData,
      fetchedAt: nowIso,
      source: 'TrafficMalta Public Feed',
    };

    serverCache.set(CACHE_KEY, trafficData, CACHE_TTL_TRAFFIC_SECONDS, STALE_TOLERANCE_SECONDS);

    return {
      data: trafficData,
      health: {
        name: 'traffic',
        label: 'TrafficMalta Public Live',
        status: 'healthy',
        lastSuccessfulFetch: nowIso,
        lastAttemptedFetch: nowIso,
        ageSeconds: 0,
        latencyMs: Date.now() - startTime,
      },
    };
  } catch (error: unknown) {
    const errorMsg = error instanceof Error ? error.message : 'Traffic parser error';
    console.warn('[Traffic Adapter] Failure:', errorMsg);

    if (cached.data) {
      return {
        data: {
          ...cached.data,
          status: 'stale',
        },
        health: {
          name: 'traffic',
          label: 'TrafficMalta Public Live',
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
        zones: {} as Record<ZoneId, TrafficZoneData>,
        fetchedAt: new Date().toISOString(),
        source: 'TrafficMalta (Unavailable)',
      },
      health: {
        name: 'traffic',
        label: 'TrafficMalta Public Live',
        status: 'unavailable',
        lastAttemptedFetch: new Date().toISOString(),
        errorSummary: errorMsg,
      },
    };
  }
}

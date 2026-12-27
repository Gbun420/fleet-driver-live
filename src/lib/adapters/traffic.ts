import { TrafficData, TrafficZoneData, ZoneId, SourceHealthItem } from '@/types/domain';
import { ALL_ZONE_IDS, MALTA_ZONES } from '@/config/zones';
import { serverCache } from './cache';
import { CACHE_TTL_TRAFFIC_SECONDS } from '@/config/constants';

const CACHE_KEY = 'live_traffic_malta';
const STALE_TOLERANCE_SECONDS = 600; // 10 minutes
const USER_AGENT =
  'Mozilla/5.0 (compatible; FleetDriverLive/1.0; Malta Driver Decision Support)';

const TRAFFIC_RSS_FEEDS = [
  'https://timesofmalta.com/rss',
  'https://www.maltatoday.com.mt/rss/news/',
  'https://newsbook.com.mt/en/category/news/feed/',
];

const TRAFFIC_KEYWORDS =
  /\b(traffic|crash|collision|accident|road\s*closure|closed|diversion|gridlock|jam|congestion|pile-?up|overturned|motorist|car\s*crash)\b/i;

const SEVERE_KEYWORDS = /\b(closed|closure|gridlock|serious|critical|fatal|blocked)\b/i;

/**
 * Normalises raw congestion percentage into status category.
 */
export function classifyTrafficCongestion(
  percent: number
): 'free' | 'moderate' | 'congested' | 'severe_gridlock' {
  if (percent < 25) return 'free';
  if (percent < 55) return 'moderate';
  if (percent < 80) return 'congested';
  return 'severe_gridlock';
}

function stripCdataAndTags(str: string): string {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export interface ParsedTrafficIncident {
  zoneId: ZoneId;
  congestionPercent: number;
  headline: string;
  reportedAt: string;
}

/**
 * Parses Malta news RSS XML for recent (last 12h) traffic/road incidents
 * and maps them to affected Malta zones.
 */
export function parseTrafficRss(
  xml: string,
  now: Date = new Date()
): { incidents: ParsedTrafficIncident[]; totalItems: number } {
  const incidents: ParsedTrafficIncident[] = [];
  let totalItems = 0;
  const nowMs = now.getTime();
  const maxAgeMs = 12 * 60 * 60 * 1000;

  const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;

  while ((match = itemRegex.exec(xml)) !== null) {
    totalItems++;
    const itemXml = match[1];
    const titleMatch = itemXml.match(/<title>([\s\S]*?)<\/title>/i);
    const descMatch = itemXml.match(/<description>([\s\S]*?)<\/description>/i);
    const pubDateMatch = itemXml.match(/<pubDate>([\s\S]*?)<\/pubDate>/i);

    const title = titleMatch ? stripCdataAndTags(titleMatch[1]) : '';
    const desc = descMatch ? stripCdataAndTags(descMatch[1]) : '';
    const combined = `${title} ${desc}`;

    if (!TRAFFIC_KEYWORDS.test(combined)) continue;

    let reportedAt = now.toISOString();
    if (pubDateMatch) {
      const pubDate = new Date(stripCdataAndTags(pubDateMatch[1]));
      if (!isNaN(pubDate.getTime())) {
        if (nowMs - pubDate.getTime() > maxAgeMs) continue;
        reportedAt = pubDate.toISOString();
      }
    }

    const combinedLower = combined.toLowerCase();
    const congestionPercent = SEVERE_KEYWORDS.test(combined) ? 85 : 65;

    for (const zoneId of ALL_ZONE_IDS) {
      const zone = MALTA_ZONES[zoneId];
      const matched =
        zone.aliases.some((a) => combinedLower.includes(a.toLowerCase())) ||
        combinedLower.includes(zone.name.toLowerCase());
      if (matched) {
        incidents.push({
          zoneId,
          congestionPercent,
          headline: title,
          reportedAt,
        });
      }
    }
  }

  return { incidents, totalItems };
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
        label: 'Malta Live Traffic Incidents',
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
    const feedResults = await Promise.all(
      TRAFFIC_RSS_FEEDS.map(async (url) => {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 5000);
        try {
          const res = await fetch(url, {
            signal: controller.signal,
            headers: {
              'User-Agent': USER_AGENT,
              Accept: 'application/rss+xml, application/xml, text/xml, */*',
            },
            next: { revalidate: CACHE_TTL_TRAFFIC_SECONDS },
          });
          if (!res.ok) return null;
          const xml = await res.text();
          return parseTrafficRss(xml, now);
        } catch {
          return null;
        } finally {
          clearTimeout(timeout);
        }
      })
    );

    const validFeeds = feedResults.filter(
      (r): r is { incidents: ParsedTrafficIncident[]; totalItems: number } =>
        r !== null && r.totalItems > 0
    );

    if (validFeeds.length === 0) {
      if (cached.data) {
        return {
          data: {
            ...cached.data,
            status: 'stale',
          },
          health: {
            name: 'traffic',
            label: 'Malta Live Traffic Incidents',
            status: 'stale',
            lastSuccessfulFetch: cached.fetchedAt,
            lastAttemptedFetch: nowIso,
            ageSeconds: cached.fetchedAt
              ? Math.floor((Date.now() - new Date(cached.fetchedAt).getTime()) / 1000)
              : 0,
            isFallback: true,
            errorSummary: 'All Malta live traffic incident feeds temporarily unreachable',
          },
        };
      }

      return {
        data: {
          status: 'unavailable',
          zones: {} as Record<ZoneId, TrafficZoneData>,
          fetchedAt: nowIso,
          source: 'Malta Traffic Incidents (Unavailable)',
        },
        health: {
          name: 'traffic',
          label: 'Malta Live Traffic Incidents',
          status: 'unavailable',
          lastAttemptedFetch: nowIso,
          errorSummary: 'Live Malta traffic incident feeds unreachable',
        },
      };
    }

    const zonesData = {} as Record<ZoneId, TrafficZoneData>;
    for (const feed of validFeeds) {
      for (const inc of feed.incidents) {
        const existing = zonesData[inc.zoneId];
        if (!existing || inc.congestionPercent > existing.congestionPercent) {
          zonesData[inc.zoneId] = {
            zoneId: inc.zoneId,
            congestionPercent: inc.congestionPercent,
            status: classifyTrafficCongestion(inc.congestionPercent),
            reportedAt: inc.reportedAt,
            incidentNotes: inc.headline,
          };
        }
      }
    }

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
      source: 'Malta Live Traffic Incidents (Times of Malta / MaltaToday / Newsbook)',
    };

    serverCache.set(CACHE_KEY, trafficData, CACHE_TTL_TRAFFIC_SECONDS, STALE_TOLERANCE_SECONDS);

    return {
      data: trafficData,
      health: {
        name: 'traffic',
        label: 'Malta Live Traffic Incidents',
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
          label: 'Malta Live Traffic Incidents',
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
        zones: {} as Record<ZoneId, TrafficZoneData>,
        fetchedAt: nowIso,
        source: 'Malta Traffic Incidents (Unavailable)',
      },
      health: {
        name: 'traffic',
        label: 'Malta Live Traffic Incidents',
        status: 'unavailable',
        lastAttemptedFetch: nowIso,
        errorSummary: errorMsg,
      },
    };
  }
}

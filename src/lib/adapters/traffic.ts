import { TrafficData, TrafficZoneData, ZoneId, SourceHealthItem } from '@/types/domain';
import { ALL_ZONE_IDS, MALTA_ZONES } from '@/config/zones';

const USER_AGENT =
  'Mozilla/5.0 (compatible; FleetDriverLive/1.0; Malta Driver Decision Support)';

const TRAFFIC_RSS_FEEDS = [
  'https://timesofmalta.com/rss',
  'https://www.maltatoday.com.mt/rss/news/',
  'https://newsbook.com.mt/en/category/news/feed/',
];

const TRAFFIC_KEYWORDS =
  /\b(traffic|crash|collision|accident|road\s*closure|closed|diversion|gridlock|jam|congestion|pile-?up|overturned|motorist|car\s*crash)\b/i;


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

    if (!pubDateMatch) continue;
    const pubDate = new Date(stripCdataAndTags(pubDateMatch[1]));
    if (!Number.isFinite(pubDate.getTime()) || pubDate.getTime() > nowMs || nowMs - pubDate.getTime() > maxAgeMs) continue;
    const reportedAt = pubDate.toISOString();

    const combinedLower = combined.toLowerCase();

    for (const zoneId of ALL_ZONE_IDS) {
      const zone = MALTA_ZONES[zoneId];
      const matched =
        zone.aliases.some((a) => combinedLower.includes(a.toLowerCase())) ||
        combinedLower.includes(zone.name.toLowerCase());
      if (matched) {
        incidents.push({
          zoneId,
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
            cache: 'no-store',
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

    // RSS reports incidents, not speeds or congestion percentages. The current
    // domain cannot represent advisory-only evidence: fail closed until a
    // measured traffic provider is configured, rather than inventing 20/65/85%.
    const trafficData: TrafficData = {
      status: 'unavailable',
      zones: {} as Record<ZoneId, TrafficZoneData>,
      fetchedAt: nowIso,
      source: 'Malta news RSS advisories (no measured traffic data)',
    };

    return {
      data: trafficData,
      health: {
        name: 'traffic',
        label: 'Malta Traffic Measurements',
        status: 'unavailable',
        errorSummary: 'News RSS is reachable but provides no measured congestion or road speeds',
        lastAttemptedFetch: nowIso,
        ageSeconds: 0,
        latencyMs: Date.now() - startTime,
      },
    };
  } catch (error: unknown) {
    const errorMsg = error instanceof Error ? error.message : 'Traffic parser error';
    console.warn('[Traffic Adapter] Failure:', errorMsg);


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

import { parse } from 'date-fns';
import { fromZonedTime, formatInTimeZone } from 'date-fns-tz';
import { EventsData, MaltaEvent, ZoneId, SourceHealthItem } from '@/types/domain';
import { ALL_ZONE_IDS, MALTA_ZONES } from '@/config/zones';
import { serverCache } from './cache';
import { CACHE_TTL_EVENTS_SECONDS } from '@/config/constants';

const CACHE_KEY = 'live_events_malta';
const STALE_TOLERANCE_SECONDS = 7200; // 2 hours
const USER_AGENT =
  'Mozilla/5.0 (compatible; FleetDriverLive/1.0; Malta Driver Decision Support)';
const WHATSON_URL = 'https://www.whatson.com.mt/';

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&ndash;/g, '–')
    .replace(/&mdash;/g, '—')
    .replace(/&rsquo;/g, '’')
    .replace(/&lsquo;/g, '‘')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Maps an event locality/venue string to our standard ZoneId.
 */
export function mapLocalityToZoneId(localityOrVenue: string): ZoneId | null {
  const text = localityOrVenue.toLowerCase();
  for (const zoneId of ALL_ZONE_IDS) {
    const zone = MALTA_ZONES[zoneId];
    if (
      zone.aliases.some((alias) => text.includes(alias.toLowerCase())) ||
      text.includes(zone.name.toLowerCase())
    ) {
      return zoneId;
    }
  }

  if (text.includes('mfcc') || text.includes('ta qali') || text.includes('national stadium'))
    return 'attard-ta-qali';
  if (
    text.includes('mcc') ||
    text.includes('mediterranean conference centre') ||
    text.includes('teatru manoel')
  )
    return 'valletta-floriana';
  if (text.includes('uno') || text.includes('gianpula') || text.includes('clubbing'))
    return 'mdina-rabat';
  if (text.includes('spinola') || text.includes('paceville') || text.includes('eden'))
    return 'st-julians-paceville';
  if (
    text.includes('strand') ||
    text.includes('tigne') ||
    text.includes('ferries') ||
    text.includes('salesjan')
  )
    return 'sliema-gzira';

  return null;
}

function classifyDemandImpact(category: string): 'low' | 'medium' | 'high' {
  const c = category.toLowerCase();
  if (
    c.includes('music') ||
    c.includes('club') ||
    c.includes('festival') ||
    c.includes('concert') ||
    c.includes('sport') ||
    c.includes('party')
  ) {
    return 'high';
  }
  if (
    c.includes('theatre') ||
    c.includes('food') ||
    c.includes('arts') ||
    c.includes('family') ||
    c.includes('christmas') ||
    c.includes('new year')
  ) {
    return 'medium';
  }
  return 'low';
}

function parseWhatsOnDate(dateText: string, now: Date): { startIso: string; endIso?: string; isEstimated: boolean } {
  const cleaned = dateText.replace(/\s+/g, ' ').trim();
  if (!cleaned || /on now|today/i.test(cleaned)) {
    return { startIso: now.toISOString(), isEstimated: true };
  }
  if (/^until\b/i.test(cleaned)) {
    const end = parseWhatsOnDate(cleaned.replace(/^until\s*/i, ''), now);
    const localDate = formatInTimeZone(end.startIso, 'Europe/Malta', 'yyyy-MM-dd');
    return { startIso: now.toISOString(), endIso: fromZonedTime(`${localDate}T23:59:59`, 'Europe/Malta').toISOString(), isEstimated: true };
  }
  const dmyMatch = cleaned.match(/(\d{1,2}\s+[A-Za-z]{3}\s+\d{4})/);
  if (dmyMatch) {
    const dt = parse(dmyMatch[1], 'd MMM yyyy', now);
    if (!isNaN(dt.getTime())) {
      return { startIso: fromZonedTime(dt, 'Europe/Malta').toISOString(), isEstimated: true };
    }
  }
  const dmMatch = cleaned.match(/(\d{1,2}\s+[A-Za-z]{3})/);
  if (dmMatch) {
    const dt = parse(`${dmMatch[1]} ${formatInTimeZone(now, 'Europe/Malta', 'yyyy')}`, 'd MMM yyyy', now);
    if (!isNaN(dt.getTime())) {
      return { startIso: fromZonedTime(dt, 'Europe/Malta').toISOString(), isEstimated: true };
    }
  }
  return { startIso: now.toISOString(), isEstimated: true };
}

/**
 * Parses WhatsOn Malta (whatson.com.mt) `<article class="ev-card">` listings.
 */
export function parseWhatsOnHtml(html: string, now: Date = new Date()): MaltaEvent[] {
  const events: MaltaEvent[] = [];
  const cardRegex = /<article class="ev-card">([\s\S]*?)<\/article>/gi;
  let match: RegExpExecArray | null;
  let count = 0;

  while ((match = cardRegex.exec(html)) !== null && count < 20) {
    const cardHtml = match[1];
    const hrefMatch = cardHtml.match(/class="ev-card__link"\s+href="([^"]+)"/i);
    const catMatch = cardHtml.match(/class="ev-card__cat"[^>]*>([\s\S]*?)<\/span>/i);
    const titleMatch = cardHtml.match(/<h3 class="ev-card__title">([\s\S]*?)<\/h3>/i);
    const locMatch = cardHtml.match(
      /<p class="ev-card__meta">\s*<i class="bi bi-geo-alt"[^>]*><\/i>([\s\S]*?)<\/p>/i
    );
    const dateMatch = cardHtml.match(
      /<p class="ev-card__meta">\s*<i class="bi bi-clock"[^>]*><\/i>([\s\S]*?)<\/p>/i
    );
    const badgeDateMatch = cardHtml.match(/class="ev-card__date[^"]*">([\s\S]*?)<\/span>\s*<\/div>/i);

    const title = titleMatch ? decodeHtmlEntities(titleMatch[1].replace(/<[^>]+>/g, '')) : '';
    if (!title) continue;

    const category = catMatch ? decodeHtmlEntities(catMatch[1].replace(/<[^>]+>/g, '')) : 'Event';
    if (/online events/i.test(category)) continue; // Online events don't drive taxi demand

    const locality = locMatch
      ? decodeHtmlEntities(locMatch[1].replace(/<[^>]+>/g, ''))
      : 'Malta';
    const rawDate = dateMatch
      ? decodeHtmlEntities(dateMatch[1].replace(/<[^>]+>/g, ''))
      : badgeDateMatch
        ? decodeHtmlEntities(badgeDateMatch[1].replace(/<[^>]+>/g, ''))
        : 'On now';

    const zoneId = mapLocalityToZoneId(locality);
    if (!zoneId) continue; // Do not invent a zone for unknown venues or Gozo listings.
    const { startIso, endIso, isEstimated } = parseWhatsOnDate(rawDate, now);
    const href = hrefMatch ? hrefMatch[1].replace(/^\//, '') : '';
    const sourceUrl = href ? new URL(href, WHATSON_URL).toString() : WHATSON_URL;

    count++;
    events.push({
      id: `whatson-${count}-${href || title.slice(0, 16).replace(/\W+/g, '-')}`,
      title,
      locality,
      venue: locality,
      category,
      zoneId,
      startDate: startIso,
      endDate: endIso,
      isEstimatedWindow: isEstimated,
      expectedDemandImpact: classifyDemandImpact(category),
      sourceUrl,
    });
  }

  return events;
}

export async function fetchMaltaEvents(): Promise<{
  data: EventsData;
  health: SourceHealthItem;
}> {
  const startTime = Date.now();
  const cached = serverCache.get<EventsData>(CACHE_KEY);

  if (cached.isFresh && cached.data) {
    return {
      data: cached.data,
      health: {
        name: 'events',
        label: 'WhatsOn Malta Live Events',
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

    const response = await fetch(WHATSON_URL, {
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml,*/*',
      },
      cache: 'no-store',
    }).catch(() => null);
    clearTimeout(timeout);

    let events: MaltaEvent[] = [];

    if (response && response.ok) {
      const html = await response.text();
      events = parseWhatsOnHtml(html, now);
    }

    if (events.length === 0) {
      if (cached.data) {
        return {
          data: {
            ...cached.data,
            status: 'stale',
          },
          health: {
            name: 'events',
            label: 'WhatsOn Malta Live Events',
            status: 'stale',
            lastSuccessfulFetch: cached.fetchedAt,
            lastAttemptedFetch: nowIso,
            ageSeconds: cached.fetchedAt
              ? Math.floor((Date.now() - new Date(cached.fetchedAt).getTime()) / 1000)
              : 0,
            isFallback: true,
            errorSummary: 'WhatsOn Malta returned 0 parseable events; using stale cache',
          },
        };
      }

      return {
        data: {
          status: 'unavailable',
          events: [],
          fetchedAt: nowIso,
          source: 'WhatsOn Malta (Unavailable)',
        },
        health: {
          name: 'events',
          label: 'WhatsOn Malta Live Events',
          status: 'unavailable',
          lastAttemptedFetch: nowIso,
          errorSummary: 'WhatsOn Malta feed unreachable or returned 0 events',
        },
      };
    }

    const eventsData: EventsData = {
      status: 'live',
      events,
      fetchedAt: nowIso,
      source: 'WhatsOn Malta Live Events',
    };

    serverCache.set(CACHE_KEY, eventsData, CACHE_TTL_EVENTS_SECONDS, STALE_TOLERANCE_SECONDS);

    return {
      data: eventsData,
      health: {
        name: 'events',
        label: 'WhatsOn Malta Live Events',
        status: 'healthy',
        lastSuccessfulFetch: nowIso,
        lastAttemptedFetch: nowIso,
        ageSeconds: 0,
        latencyMs: Date.now() - startTime,
      },
    };
  } catch (error: unknown) {
    const errorMsg = error instanceof Error ? error.message : 'Events adapter error';
    console.warn('[Events Adapter] Error:', errorMsg);

    if (cached.data) {
      return {
        data: {
          ...cached.data,
          status: 'stale',
        },
        health: {
          name: 'events',
          label: 'WhatsOn Malta Live Events',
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
        events: [],
        fetchedAt: nowIso,
        source: 'WhatsOn Malta (Unavailable)',
      },
      health: {
        name: 'events',
        label: 'WhatsOn Malta Live Events',
        status: 'unavailable',
        lastAttemptedFetch: nowIso,
        errorSummary: errorMsg,
      },
    };
  }
}

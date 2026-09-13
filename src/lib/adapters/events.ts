import { EventsData, MaltaEvent, ZoneId, SourceHealthItem } from '@/types/domain';
import { ALL_ZONE_IDS, MALTA_ZONES } from '@/config/zones';
import { serverCache } from './cache';
import { CACHE_TTL_EVENTS_SECONDS } from '@/config/constants';

const CACHE_KEY = 'live_events_malta';
const STALE_TOLERANCE_SECONDS = 7200; // 2 hours

/**
 * Maps an event locality/venue string to our standard ZoneId.
 */
export function mapLocalityToZoneId(localityOrVenue: string): ZoneId {
  const text = localityOrVenue.toLowerCase();
  for (const zoneId of ALL_ZONE_IDS) {
    const zone = MALTA_ZONES[zoneId];
    if (zone.aliases.some((alias) => text.includes(alias.toLowerCase())) || text.includes(zone.name.toLowerCase())) {
      return zoneId;
    }
  }

  // Common specific venues in Malta
  if (text.includes('mfcc') || text.includes('ta qali') || text.includes('national stadium')) return 'attard-ta-qali';
  if (text.includes('mcc') || text.includes('mediterranean conference centre') || text.includes('teatru manoel')) return 'valletta-floriana';
  if (text.includes('uno') || text.includes('gianpula') || text.includes('clubbing')) return 'mdina-rabat';
  if (text.includes('spinola') || text.includes('paceville') || text.includes('eden')) return 'st-julians-paceville';
  if (text.includes('strand') || text.includes('tigne') || text.includes('ferries')) return 'sliema-gzira';

  return 'valletta-floriana'; // fallback central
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
        label: 'VisitMalta Events Portal',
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

    // Official VisitMalta public events calendar feed
    const response = await fetch('https://www.visitmalta.com/en/events-calendar/', {
      signal: controller.signal,
      headers: {
        'User-Agent': 'FleetDriverLive/1.0 (Malta Driver Decision Support; +https://github.com)',
        'Accept': 'text/html,application/json,*/*',
      },
      next: { revalidate: CACHE_TTL_EVENTS_SECONDS },
    }).catch(() => null);
    clearTimeout(timeout);

    const events: MaltaEvent[] = [];
    const nowIso = new Date().toISOString();

    if (response && response.ok) {
      const html = await response.text();
      // Regular expression extraction from HTML markup for event articles/cards
      const eventRegex = /<h[234][^>]*class="[^"]*event[^"]*"[^>]*>(.*?)<\/h[234]>[\s\S]*?(?:location|venue|locality)[^>]*>(.*?)<\/(?:span|p|div)>/gi;
      let match;
      let count = 0;
      while ((match = eventRegex.exec(html)) !== null && count < 15) {
        count++;
        const title = match[1].replace(/<[^>]+>/g, '').trim();
        const loc = match[2].replace(/<[^>]+>/g, '').trim();
        const zoneId = mapLocalityToZoneId(loc + ' ' + title);

        events.push({
          id: `evt-${count}-${Date.now()}`,
          title: title || 'Cultural & Community Event',
          locality: loc || 'Malta',
          venue: loc || 'Central Venue',
          category: 'public_event',
          zoneId,
          startDate: new Date(Date.now() + (count * 2) * 3600 * 1000).toISOString(),
          isEstimatedWindow: true,
          expectedDemandImpact: 'medium',
          sourceUrl: 'https://www.visitmalta.com/en/events-calendar/',
        });
      }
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
            label: 'VisitMalta Events Portal',
            status: 'stale',
            lastSuccessfulFetch: cached.fetchedAt,
            lastAttemptedFetch: nowIso,
            ageSeconds: cached.fetchedAt ? Math.floor((Date.now() - new Date(cached.fetchedAt).getTime()) / 1000) : 0,
            isFallback: true,
            errorSummary: 'VisitMalta public page markup updated or no active listings returned',
          },
        };
      }

      // Explicitly return unavailable when empty, NO fake live data!
      return {
        data: {
          status: 'unavailable',
          events: [],
          fetchedAt: nowIso,
          source: 'VisitMalta Events (Unavailable)',
        },
        health: {
          name: 'events',
          label: 'VisitMalta Events Portal',
          status: 'unavailable',
          lastAttemptedFetch: nowIso,
          errorSummary: 'VisitMalta feed unreachable or returned 0 events',
        },
      };
    }

    const eventsData: EventsData = {
      status: 'live',
      events,
      fetchedAt: nowIso,
      source: 'VisitMalta Public Events Portal',
    };

    serverCache.set(CACHE_KEY, eventsData, CACHE_TTL_EVENTS_SECONDS, STALE_TOLERANCE_SECONDS);

    return {
      data: eventsData,
      health: {
        name: 'events',
        label: 'VisitMalta Events Portal',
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
          label: 'VisitMalta Events Portal',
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
        events: [],
        fetchedAt: new Date().toISOString(),
        source: 'VisitMalta Events (Unavailable)',
      },
      health: {
        name: 'events',
        label: 'VisitMalta Events Portal',
        status: 'unavailable',
        lastAttemptedFetch: new Date().toISOString(),
        errorSummary: errorMsg,
      },
    };
  }
}

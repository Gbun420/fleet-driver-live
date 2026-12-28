import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchMaltaAirportData, parseMiaArrivalsHtml } from '@/lib/adapters/airport';
import { parseVcpScheduleHtml, fetchVallettaCruiseData } from '@/lib/adapters/cruise';
import { serverCache } from '@/lib/adapters/cache';
import { fetchMaltaTraffic, parseTrafficRss } from '@/lib/adapters/traffic';

import { fetchMaltaWeather } from '@/lib/adapters/weather';

import { fetchMaltaEvents, parseWhatsOnHtml } from '@/lib/adapters/events';

const eventCard = (date: string, href = 'en/events/test') => `<article class="ev-card"><a class="ev-card__link" href="${href}"><h3 class="ev-card__title">Test</h3><p class="ev-card__meta"><i class="bi bi-geo-alt"></i>Sliema</p><p class="ev-card__meta"><i class="bi bi-clock"></i>${date}</p></a></article>`;
describe('event schedule precision', () => {
  it('does not silently move unmapped venues to Valletta', () => {
    expect(parseWhatsOnHtml(eventCard('28 Dec 2026').replace('Sliema', 'Victoria, Gozo'))).toEqual([]);
  });
  it('does not parse Until end dates as precise future starts', () => {
    const [event] = parseWhatsOnHtml(eventCard('Until 4 Jan 2027'), new Date('2026-12-28T17:30:00Z'));
    expect(event.isEstimatedWindow).toBe(true);
    expect(event.startDate).toBe('2026-12-28T17:30:00.000Z');
    expect(event.endDate).toBe('2027-01-04T22:59:59.000Z');
  });
  it('treats date-only events as estimated windows in Malta, not server-local times', () => {
    const [event] = parseWhatsOnHtml(eventCard('Mon 28 Dec 2026', 'https://www.whatson.com.mt/en/events/test'));
    expect(event.startDate).toBe('2026-12-27T23:00:00.000Z');
    expect(event.isEstimatedWindow).toBe(true);
    expect(event.sourceUrl).toBe('https://www.whatson.com.mt/en/events/test');
  });
});

const weatherPayload = (time = '2026-12-28T18:30') => ({ current: { time, temperature_2m: 14, precipitation: 0, rain: 0, weather_code: 1, wind_speed_10m: 8 } });
describe('weather freshness', () => {
  it('rejects empty success payloads rather than reporting healthy live weather', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({})));
    expect((await fetchMaltaWeather()).data.status).toBe('unavailable');
  });
  it('rejects old provider timestamps even when the HTTP response is fresh', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(weatherPayload('2026-12-27T18:30'))));
    expect((await fetchMaltaWeather()).data.status).toBe('unavailable');
  });
  it('keeps missing forecast rain unknown instead of inventing a dry forecast', async () => {
    const fetcher = vi.fn().mockResolvedValue(Response.json(weatherPayload()));
    vi.stubGlobal('fetch', fetcher);
    const result = await fetchMaltaWeather();
    expect(result.data.status).toBe('live');
    expect(result.data.forecastNext3HoursRainMm).toBeNull();
    expect(String(fetcher.mock.calls[0][0])).toContain('forecast_days=2');
  });
});

const rssItem = (date: string) => `<rss><channel><item><title>Traffic collision in Sliema</title>${date ? `<pubDate>${date}</pubDate>` : ''}</item></channel></rss>`;

describe('traffic evidence', () => {
  it('does not turn news headlines or absence of headlines into measured congestion', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => new Response(rssItem('Mon, 28 Dec 2026 17:00:00 GMT'))));
    const result = await fetchMaltaTraffic();
    expect(result.data.status).toBe('unavailable');
    expect(result.health.status).toBe('unavailable');
    expect(result.data.zones).toEqual({});
    expect(result.health.errorSummary).toMatch(/not measured|no measured/i);
  });
  it('does not resurrect legacy fabricated traffic from the shared cache', async () => {
    serverCache.set('live_traffic_malta', { status: 'live', zones: { 'sliema-gzira': { congestionPercent: 20, status: 'free' } } }, 60, 60);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('unavailable', { status: 503 })));
    const result = await fetchMaltaTraffic();
    expect(result.data.status).toBe('unavailable');
    expect(result.data.zones).toEqual({});
  });
  it('does not assign fetch time to undated or future-dated incidents', () => {
    expect(parseTrafficRss(rssItem(''), new Date('2026-12-28T17:30:00Z')).incidents).toEqual([]);
    expect(parseTrafficRss(rssItem('Tue, 29 Dec 2026 17:00:00 GMT'), new Date('2026-12-28T17:30:00Z')).incidents).toEqual([]);
  });
});

// Minimal provider-shaped fixtures, not production observations.
const flightRow = (status: string, date = '2026-12-28T18:45:00') =>
  `toggleSaveFlight(JSON.parse('${JSON.stringify({ flight: 'TEST 1', destination: 'Test', date_time: date, status }).replace(/"/g, '&quot;')}' || '[]'))`;
const cruiseRow = `<div class="schedule-item-row"><div class="eta"><div class="hide-mobile mobile-schedule-title">Arrival</div>28 Dec 2026 | 17:00</div><div class="etd"><div class="hide-mobile mobile-schedule-title">Departure</div>28 Dec 2026 | 22:00</div><div class="shipname"><div class="hide-mobile mobile-schedule-title">Ship</div>Test Ship</div><div class="cruiseline"><div class="hide-mobile mobile-schedule-title">Cruise Line</div>Test Line</div><div class="call-type"><div class="hide-mobile mobile-schedule-title">Call Type</div>Transit</div></div>`;

beforeEach(() => { serverCache.clear(); vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-28T17:30:00Z')); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('airport provenance', () => {
  it('does not invent flight arrivals from regional ADS-B states when MIA is unavailable', async () => {
    const fetcher = vi.fn().mockImplementation(async (url: string) => String(url).includes('opensky')
      ? Response.json({ states: [['abc', 'TEST', 'Malta', 0, 0, 14.4, 35.9, 500, false, 50, 0, -5]] })
      : new Response('unavailable', { status: 503 }));
    vi.stubGlobal('fetch', fetcher);
    const result = await fetchMaltaAirportData();
    expect(result.data.status).toBe('unavailable');
    expect(result.data.flights).toEqual([]);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('rejects stale airport boards instead of marking yesterday flights live', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(flightRow('Landed at 18:20', '2026-12-27T18:00:00'))));
    const result = await fetchMaltaAirportData();
    expect(result.data.status).toBe('unavailable');
    expect(result.data.flights).toEqual([]);
  });
  it('recognises the MIA Now at estimate and rolls midnight delays forward', () => {
    const [flight] = parseMiaArrivalsHtml(flightRow('Now at 00:25', '2026-12-28T23:50:00'));
    expect(flight.status).toBe('delayed');
    expect(flight.estimatedArrival).toBe('2026-12-28T23:25:00.000Z');
    expect(flight.delayMinutes).toBe(35);
  });
});

describe('upstream request freshness', () => {
  it.each([
    ['airport', fetchMaltaAirportData], ['cruise', fetchVallettaCruiseData],
    ['events', fetchMaltaEvents], ['weather', fetchMaltaWeather], ['traffic', fetchMaltaTraffic],
  ] as const)('%s bypasses the Next data cache when refreshing its own cache', async (_name, adapter) => {
    const fetcher = vi.fn().mockImplementation(async () => new Response('unavailable', { status: 503 }));
    vi.stubGlobal('fetch', fetcher);
    await adapter();
    expect(fetcher).toHaveBeenCalled();
    for (const [, options] of fetcher.mock.calls) {
      expect(options.cache).toBe('no-store');
      expect(options.next).toBeUndefined();
    }
  });
});

describe('feed integrity', () => {
  it('parses nested mobile cruise headings without discarding ship names', () => {
    const parsed = parseVcpScheduleHtml(cruiseRow);
    expect(parsed.parsedRowCount).toBe(1);
    expect(parsed.arrivals[0]).toMatchObject({ vesselName: 'Test Ship', cruiseLine: 'Test Line', status: 'scheduled' });
    expect(parsed.arrivals[0].berth).toBeUndefined();
  });
  it('does not present a cruise timetable as observed live berthing', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(cruiseRow)));
    const result = await fetchVallettaCruiseData();
    expect(result.data.status).toBe('scheduled');
    expect(result.data.source).toMatch(/estimated/i);
  });
});

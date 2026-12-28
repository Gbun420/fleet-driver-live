import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseMiaArrivalsHtml } from '@/lib/adapters/airport';
import { parseVcpScheduleHtml } from '@/lib/adapters/cruise';
import { parseWhatsOnHtml } from '@/lib/adapters/events';
import { parseTrafficRss } from '@/lib/adapters/traffic';
import { fetchMaltaWeather } from '@/lib/adapters/weather';
import { serverCache } from '@/lib/adapters/cache';

// Opt-in replay of genuine, public GET captures; no network or private config.
const dir = process.env.FLEET_PUBLIC_FEED_AUDIT_DIR;
describe.skipIf(!dir)('captured public upstream responses', () => {
  const read = (name: string) => readFileSync(join(dir!, `${name}.txt`), 'utf8');
  const now = new Date('2026-12-28T17:31:35Z');
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); serverCache.clear(); });
  it('parses real MIA, cruise, events and RSS captures', () => {
    const flights = parseMiaArrivalsHtml(read('airport'));
    const cruise = parseVcpScheduleHtml(read('cruise'), now);
    const events = parseWhatsOnHtml(read('events'), now);
    const rss = ['times', 'maltatoday', 'newsbook'].map((name) => ({ name, ...parseTrafficRss(read(name), now) }));
    console.info(JSON.stringify({ flights: flights.length, sampleFlight: flights[0], parsedCruiseRows: cruise.parsedRowCount, upcomingCruiseCalls: cruise.arrivals.length, sampleCruise: cruise.arrivals[0], events: events.length, sampleEvent: events[0], rss }, null, 2));
    expect(flights.length).toBeGreaterThan(0);
    expect(cruise.parsedRowCount).toBeGreaterThan(0);
    expect(cruise.arrivals[0].vesselName).not.toBe('Ship');
    expect(events.length).toBeGreaterThan(0);
    for (const feed of rss) expect(feed.totalItems).toBeGreaterThan(0);
  });
  it('accepts a genuine Open-Meteo current payload at capture time', async () => {
    vi.useFakeTimers(); vi.setSystemTime(now); serverCache.clear();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(read('weather'))));
    const result = await fetchMaltaWeather();
    console.info(JSON.stringify(result, null, 2));
    expect(result.data.status).toBe('live');
    expect(result.data.temperatureC).not.toBeNull();
  });
});

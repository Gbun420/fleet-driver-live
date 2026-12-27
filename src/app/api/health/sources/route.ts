import { NextResponse } from 'next/server';
import { fetchMaltaWeather } from '@/lib/adapters/weather';
import { fetchMaltaTraffic } from '@/lib/adapters/traffic';
import { fetchMaltaAirportData } from '@/lib/adapters/airport';
import { fetchVallettaCruiseData } from '@/lib/adapters/cruise';
import { fetchMaltaEvents } from '@/lib/adapters/events';
import { SourceHealthItem } from '@/types/domain';

export async function GET() {
  const weatherPromise = fetchMaltaWeather().then((r) => r.health);
  const trafficPromise = fetchMaltaTraffic().then((r) => r.health);
  const airportPromise = fetchMaltaAirportData().then((r) => r.health);
  const cruisePromise = fetchVallettaCruiseData().then((r) => r.health);
  const eventsPromise = fetchMaltaEvents().then((r) => r.health);

  const results = await Promise.allSettled([
    weatherPromise,
    trafficPromise,
    airportPromise,
    cruisePromise,
    eventsPromise,
  ]);

  const sources: SourceHealthItem[] = [];

  for (const res of results) {
    if (res.status === 'fulfilled') {
      sources.push(res.value);
    }
  }

  return NextResponse.json({
    timestamp: new Date().toISOString(),
    sources,
  });
}

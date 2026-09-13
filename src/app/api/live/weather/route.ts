import { NextResponse } from 'next/server';
import { fetchMaltaWeather } from '@/lib/adapters/weather';

export async function GET() {
  try {
    const result = await fetchMaltaWeather();
    return NextResponse.json(result, {
      headers: {
        'Cache-Control': 'public, s-maxage=120, stale-while-revalidate=300',
      },
    });
  } catch (error: unknown) {
    console.error('API /api/live/weather error:', error);
    return NextResponse.json(
      {
        data: { status: 'unavailable', fetchedAt: new Date().toISOString() },
        health: { name: 'weather', label: 'Open-Meteo Weather', status: 'unavailable', errorSummary: 'Internal error' },
      },
      { status: 500 }
    );
  }
}

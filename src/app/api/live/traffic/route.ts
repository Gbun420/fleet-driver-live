import { NextResponse } from 'next/server';
import { fetchMaltaTraffic } from '@/lib/adapters/traffic';

export async function GET() {
  try {
    const result = await fetchMaltaTraffic();
    return NextResponse.json(result, {
      headers: {
        'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120',
      },
    });
  } catch (error: unknown) {
    console.error('API /api/live/traffic error:', error);
    return NextResponse.json(
      {
        data: { status: 'unavailable', zones: {}, fetchedAt: new Date().toISOString() },
        health: { name: 'traffic', label: 'TrafficMalta Public Live', status: 'unavailable', errorSummary: 'Internal error' },
      },
      { status: 500 }
    );
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { fetchMaltaAirportData } from '@/lib/adapters/airport';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const lagParam = searchParams.get('passengerExitLag');
    const lagMinutes = lagParam ? parseInt(lagParam, 10) : 25;

    const result = await fetchMaltaAirportData(isNaN(lagMinutes) ? 25 : lagMinutes);
    return NextResponse.json(result, {
      headers: {
        'Cache-Control': 'public, s-maxage=90, stale-while-revalidate=180',
      },
    });
  } catch (error: unknown) {
    console.error('API /api/live/airport error:', error);
    return NextResponse.json(
      {
        data: { status: 'unavailable', pressureIndex: 0, fetchedAt: new Date().toISOString() },
        health: { name: 'airport', label: 'Malta Airport Arrivals', status: 'unavailable', errorSummary: 'Internal error' },
      },
      { status: 500 }
    );
  }
}

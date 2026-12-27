import { NextResponse } from 'next/server';
import { fetchVallettaCruiseData } from '@/lib/adapters/cruise';

export async function GET() {
  try {
    const result = await fetchVallettaCruiseData();
    return NextResponse.json(result, {
      headers: {
        'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
      },
    });
  } catch (error: unknown) {
    console.error('API /api/live/cruise error:', error);
    return NextResponse.json(
      {
        data: {
          status: 'unavailable',
          shipsInPortNow: 0,
          disembarkingNow: 0,
          arrivingNext4Hours: 0,
          estimatedPassengersInWindow: 0,
          pressureIndex: 0,
          arrivals: [],
          fetchedAt: new Date().toISOString(),
          source: 'Valletta Cruise Port (Unavailable)',
        },
        health: {
          name: 'cruise',
          label: 'Valletta Cruise Port Arrivals',
          status: 'unavailable',
          errorSummary: 'Internal error',
        },
      },
      { status: 500 }
    );
  }
}

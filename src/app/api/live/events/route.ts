import { NextResponse } from 'next/server';
import { fetchMaltaEvents } from '@/lib/adapters/events';

export async function GET() {
  try {
    const result = await fetchMaltaEvents();
    return NextResponse.json(result, {
      headers: {
        'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
      },
    });
  } catch (error: unknown) {
    console.error('API /api/live/events error:', error);
    return NextResponse.json(
      {
        data: { status: 'unavailable', events: [], fetchedAt: new Date().toISOString() },
        health: { name: 'events', label: 'VisitMalta Events', status: 'unavailable', errorSummary: 'Internal error' },
      },
      { status: 500 }
    );
  }
}

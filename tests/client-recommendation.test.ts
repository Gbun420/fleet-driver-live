import { describe, it, expect, vi } from 'vitest';
import { requestSharedLiveData, calculateLocalRecommendation, createLatestRequestGate, installVisibleRefresh, markLiveDataStale, markFeedHealthStale, type SharedLiveData } from '@/lib/client/recommendation';
import { MALTA_ZONES } from '@/config/zones';
import { scoreAllZones } from '@/lib/engine/scoring';
import { applyRecommendationHysteresis } from '@/lib/engine/hysteresis';
import type { Shift } from '@/types/domain';

const now = new Date('2026-09-13T20:00:00Z');
const common = { fetchedAt: now.toISOString(), source: 'test', status: 'unavailable' as const };
const liveData: SharedLiveData = {
  weather: { ...common, temperatureC: null, precipitationMm: null, rainMm: null, precipitationProbability: null, weatherCode: null, windSpeedKmh: null, forecastNext3HoursRainMm: null },
  traffic: { ...common, zones: {} as SharedLiveData['traffic']['zones'] },
  airport: { ...common, arrivalsNext30Min: 0, arrivalsNext60Min: 0, arrivalsNext90Min: 0, recentLandedPassengersExitingNow: 0, pressureIndex: 0, flights: [] },
  cruise: { ...common, shipsInPortNow: 0, disembarkingNow: 0, arrivingNext4Hours: 0, estimatedPassengersInWindow: 0, pressureIndex: 0, arrivals: [] },
  events: { ...common, events: [] },
};

it('scores private location, history and heat locally and applies local hysteresis', () => {
  const shifts: Shift[] = [{ id: 'private', startTime: '2026-09-06T20:00:00Z', onlineDurationMinutes: 120, passengerFares: 100, tips: 0, tripsCount: 5, primaryZoneId: 'sliema-gzira' }];
  const local = { driverLocation: MALTA_ZONES['sliema-gzira'].center, shifts,
    boltHeatObservations: [{ id: 'heat', zoneId: 'sliema-gzira' as const, level: 'very_busy' as const, timestamp: now.toISOString() }],
    currentTime: now, permissionStatus: 'granted' as const, hysteresisState: null, hysteresisThreshold: 6 };
  const expectedRanks = scoreAllZones({ ...liveData, ...local });
  const expectedBest = applyRecommendationHysteresis(expectedRanks, null, 6);
  const actual = calculateLocalRecommendation(liveData, local);
  expect(actual.rankedZones).toEqual(expectedRanks);
  expect(actual.bestZone).toEqual(expectedBest.effectiveBestZone);
  expect(actual.rankedZones.find(z => z.zoneId === 'sliema-gzira')?.distanceKm).toBe(0);
  expect(actual.rankedZones.find(z => z.zoneId === 'sliema-gzira')?.reasons.some(r => r.factor === 'history')).toBe(true);
  expect(actual.sourceHealth.find(s => s.name === 'gps')?.status).toBe('healthy');
  expect(actual.sourceHealth.find(s => s.name === 'bolt_heat')?.status).toBe('healthy');
  const retained = calculateLocalRecommendation(liveData, { ...local, hysteresisState: { currentRecommendedZoneId: 'msida', lastOpportunityScore: 0, lockedAtTimestamp: now.toISOString() }, hysteresisThreshold: 50 });
  expect(retained.bestZone.zoneId).toBe('msida');
  expect(retained.isHysteresisLocked).toBe(true);
});

it('uses manual position locally and reports denied GPS and expired heat honestly', () => {
  const actual = calculateLocalRecommendation(liveData, { driverLocation: null, manualZoneId: 'airport-luqa', shifts: [],
    boltHeatObservations: [{ id: 'expired', zoneId: 'airport-luqa', level: 'very_busy', timestamp: '2026-09-13T19:00:00Z' }],
    currentTime: now, permissionStatus: 'denied', hysteresisState: null, hysteresisThreshold: 6 });
  expect(actual.rankedZones.find(z => z.zoneId === 'airport-luqa')?.distanceKm).toBe(0);
  expect(actual.sourceHealth.find(s => s.name === 'gps')).toMatchObject({ status: 'permission_denied', isFallback: true });
  expect(actual.sourceHealth.find(s => s.name === 'bolt_heat')?.status).toBe('unavailable');
});

it('refreshes every 60s only while visible, resumes immediately, and removes all listeners/timers', () => {
  vi.useFakeTimers();
  try {
    const doc = new EventTarget() as EventTarget & { visibilityState: DocumentVisibilityState };
    doc.visibilityState = 'visible';
    const refresh = vi.fn();
    const cleanup = installVisibleRefresh(refresh, doc);
    vi.advanceTimersByTime(60000);
    expect(refresh).toHaveBeenCalledTimes(1);
    doc.visibilityState = 'hidden';
    vi.advanceTimersByTime(120000);
    expect(refresh).toHaveBeenCalledTimes(1);
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(refresh).toHaveBeenCalledTimes(1);
    doc.visibilityState = 'visible';
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(refresh).toHaveBeenCalledTimes(2);
    cleanup();
    vi.advanceTimersByTime(120000);
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  } finally { vi.useRealTimers(); }
});

it('prevents older requests and unmounted requests from publishing any state', () => {
  const gate = createLatestRequestGate();
  const old = gate.begin();
  const latest = gate.begin();
  expect(old.signal.aborted).toBe(true);
  expect(old.isCurrent()).toBe(false);
  expect(latest.isCurrent()).toBe(true);
  gate.cancel();
  expect(latest.signal.aborted).toBe(true);
  expect(latest.isCurrent()).toBe(false);
});

it('marks cached live/scheduled data stale on failure, preserving unavailable and timestamps', () => {
  const cached: SharedLiveData = { ...liveData, weather: { ...liveData.weather, status: 'live' }, airport: { ...liveData.airport, status: 'scheduled' } };
  const stale = markLiveDataStale(cached);
  expect(stale.weather.status).toBe('stale');
  expect(stale.airport.status).toBe('stale');
  expect(stale.events.status).toBe('unavailable');
  expect(stale.weather.fetchedAt).toBe(cached.weather.fetchedAt);
  expect(cached.weather.status).toBe('live');
  const health = markFeedHealthStale([{ name: 'weather', label: 'Weather', status: 'healthy', lastSuccessfulFetch: now.toISOString() }], 'Offline', now);
  expect(health.find(s => s.name === 'weather')).toMatchObject({ status: 'stale', errorSummary: 'Offline', lastSuccessfulFetch: now.toISOString() });
  expect(health.find(s => s.name === 'airport')?.status).toBe('unavailable');
});

// The transport must accept only public feed configuration, never the scoring inputs.
describe('shared recommendation feed transport', () => {
  it('rejects malformed or incomplete successful responses instead of spinning without an error', async () => {
    for (const body of [{}, { liveData: {} }, { liveData: { ...liveData, traffic: { ...liveData.traffic, zones: null } } }]) {
      const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => body });
      await expect(requestSharedLiveData(25, new AbortController().signal, fetcher)).rejects.toThrow('Invalid live feed response');
    }
  });

  it('reports HTTP errors and identifies expired sessions for the client redirect', async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: false, status: 503 });
    await expect(requestSharedLiveData(25, new AbortController().signal, fetcher)).rejects.toThrow('503');
    fetcher.mockResolvedValue({ ok: false, status: 401 });
    await expect(requestSharedLiveData(25, new AbortController().signal, fetcher)).rejects.toThrow('SESSION_EXPIRED');
  });

  it('sends only passenger exit lag, even if a caller holds private scoring fields', async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ liveData }) });
    const privateState = { passengerExitLag: 25, driverLocation: { lat: 35.9, lng: 14.5 },
      shifts: [{ notes: 'private' }], boltHeatObservations: [{ level: 'busy' }], hysteresisState: { private: true } };
    await requestSharedLiveData(privateState.passengerExitLag, new AbortController().signal, fetcher);
    expect(fetcher).toHaveBeenCalledOnce();
    const [url, options] = fetcher.mock.calls[0];
    expect(url).toBe('/api/live/recommendation');
    expect(options.method).toBe('POST');
    expect(JSON.parse(options.body)).toEqual({ passengerExitLag: 25 });
    expect(options.signal).toBeInstanceOf(AbortSignal);
  });
});

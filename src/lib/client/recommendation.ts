import type { AirportData, CruiseData, EventsData, SourceHealthItem, TrafficData, WeatherData } from '@/types/domain';
import { BOLT_HEAT_TTL_MS } from '@/config/constants';
import { scoreAllZones, type ScoringInputs } from '@/lib/engine/scoring';
import { applyRecommendationHysteresis, type HysteresisState } from '@/lib/engine/hysteresis';

export interface LocalRecommendationInputs extends Pick<ScoringInputs, 'driverLocation' | 'manualZoneId' | 'shifts' | 'boltHeatObservations' | 'currentTime'> {
  permissionStatus: 'prompt' | 'granted' | 'denied' | 'unavailable';
  hysteresisState: HysteresisState | null;
  hysteresisThreshold: number;
}

/** No I/O: all personalisation, location and recommendation memory remain in the browser. */
export function calculateLocalRecommendation(liveData: SharedLiveData, local: LocalRecommendationInputs) {
  const now = local.currentTime ?? new Date();
  const heat = local.boltHeatObservations.filter(obs => {
    const age = now.getTime() - Date.parse(obs.timestamp);
    return age >= 0 && age <= BOLT_HEAT_TTL_MS;
  });
  const rankedZones = scoreAllZones({ ...liveData, ...local, boltHeatObservations: heat, currentTime: now });
  const result = applyRecommendationHysteresis(rankedZones, local.hysteresisState, local.hysteresisThreshold);
  const newestHeat = Math.max(...heat.map(obs => Date.parse(obs.timestamp)));
  const sourceHealth: SourceHealthItem[] = [
    { name: 'gps', label: 'Driver Device Location',
      status: local.driverLocation ? 'healthy' : local.permissionStatus === 'denied' ? 'permission_denied' : 'unavailable',
      isFallback: !local.driverLocation,
      errorSummary: local.driverLocation ? undefined : 'Using local manual zone selection; GPS is not used',
      lastAttemptedFetch: now.toISOString() },
    { name: 'driver_history', label: 'Personal Shift History (on-device)', status: 'healthy', ageSeconds: 0 },
    { name: 'bolt_heat', label: 'Manual Bolt Heat Signal (on-device)', status: heat.length ? 'healthy' : 'unavailable',
      ageSeconds: heat.length ? Math.floor((now.getTime() - newestHeat) / 1000) : undefined },
  ];
  return { bestZone: result.effectiveBestZone, rankedZones, isHysteresisLocked: result.isHysteresisActive,
    switchReason: result.switchReason, updatedHysteresisState: result.updatedState, sourceHealth };
}

export interface SharedLiveData {
  weather: WeatherData;
  traffic: TrafficData;
  airport: AirportData;
  cruise: CruiseData;
  events: EventsData;
}

export interface SharedFeedResponse {
  liveData: SharedLiveData;
  sourceHealth?: SourceHealthItem[];
  generatedAt?: string;
}

const REQUIRED_LIVE_DATA_KEYS = ['weather', 'traffic', 'airport', 'cruise', 'events'] as const;

function isPlausibleLiveDataSource(value: unknown): value is NonNullable<SharedLiveData['weather']> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isTrafficZonesMap(value: unknown): value is NonNullable<SharedLiveData['traffic']>['zones'] {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertValidSharedLiveData(body: unknown): asserts body is SharedFeedResponse {
  const parsed = body as SharedFeedResponse | null;
  if (!parsed || typeof parsed !== 'object' || !parsed.liveData || typeof parsed.liveData !== 'object' || Array.isArray(parsed.liveData)) {
    throw new Error('Invalid live feed response');
  }
  for (const key of REQUIRED_LIVE_DATA_KEYS) {
    if (!isPlausibleLiveDataSource(parsed.liveData[key as keyof SharedLiveData])) {
      throw new Error('Invalid live feed response');
    }
  }

  const traffic = parsed.liveData.traffic;
  if (!isTrafficZonesMap(traffic.zones)) {
    throw new Error('Invalid live feed response');
  }
}

export function createLatestRequestGate() {
  let sequence = 0;
  let controller: AbortController | null = null;
  return {
    begin() {
      controller?.abort();
      controller = new AbortController();
      const current = ++sequence;
      return { signal: controller.signal, abort: () => { if (current === sequence) controller?.abort(); }, isCurrent: () => current === sequence };
    },
    cancel() { sequence++; controller?.abort(); controller = null; },
  };
}

/** No hidden-tab network polling; returning to the foreground refreshes immediately. */
export function installVisibleRefresh(
  refresh: () => void,
  visibility: Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'> = document,
) {
  const refreshIfVisible = () => { if (visibility.visibilityState === 'visible') refresh(); };
  const timer = setInterval(refreshIfVisible, 60_000);
  visibility.addEventListener('visibilitychange', refreshIfVisible);
  return () => { clearInterval(timer); visibility.removeEventListener('visibilitychange', refreshIfVisible); };
}

export function markLiveDataStale(data: SharedLiveData): SharedLiveData {
  const stale = <T extends { status: string }>(source: T): T => ({ ...source, status: source.status === 'unavailable' ? 'unavailable' : 'stale' });
  return { weather: stale(data.weather), traffic: stale(data.traffic), airport: stale(data.airport), cruise: stale(data.cruise), events: stale(data.events) };
}

export const SHARED_SOURCE_NAMES = ['weather', 'traffic', 'airport', 'cruise', 'events'] as const;

export function markFeedHealthStale(health: SourceHealthItem[], error: string, now = new Date()): SourceHealthItem[] {
  return SHARED_SOURCE_NAMES.map(name => {
    const previous = health.find(source => source.name === name);
    return { ...previous, name, label: previous?.label ?? name,
      status: previous && previous.status !== 'unavailable' ? 'stale' : 'unavailable',
      lastAttemptedFetch: now.toISOString(), errorSummary: error };
  });
}

/** Deliberately allowlist the body; device location and driver records stay on-device. */
export async function requestSharedLiveData(
  passengerExitLag: number,
  signal: AbortSignal,
  fetcher: typeof fetch = fetch,
): Promise<SharedFeedResponse> {
  const response = await fetcher('/api/live/recommendation', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passengerExitLag }),
    signal,
  });
  if (!response.ok) throw new Error(response.status === 401 ? 'SESSION_EXPIRED' : `Live feed request failed (${response.status})`);
  const body = await response.json().catch(() => ({}));
  assertValidSharedLiveData(body);
  return body;
}

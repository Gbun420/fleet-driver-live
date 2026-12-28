import type { Metadata } from 'next';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Crown, RefreshCw, Activity, Compass, Navigation as NavIcon } from 'lucide-react';
import { Navbar, SessionInfo } from '@/components/Navbar';
import { LiveConditionsBar } from '@/components/LiveConditionsBar';
import { BestZoneHero } from '@/components/BestZoneHero';
import { WeeklyFinancialCard } from '@/components/WeeklyFinancialCard';
import { SourceHealthModal } from '@/components/SourceHealthModal';
import { DisclaimerFooter } from '@/components/DisclaimerFooter';
import { useGeolocation } from '@/lib/hooks/useGeolocation';
import { useShiftManager } from '@/lib/hooks/useShiftManager';
import { getDriverSettings } from '@/lib/storage/db';
import { calculateWeeklyProgress } from '@/lib/engine/finance';
import { HysteresisState } from '@/lib/engine/hysteresis';
import { DEFAULT_SETTINGS } from '@/config/constants';
import {
  DriverSettings,
  SourceHealthItem,
  ZoneId,
  ZoneOpportunity,
} from '@/types/domain';
import { SharedLiveData } from '@/lib/client/recommendation';

export const metadata: Metadata = {
  title: 'Ferrugia Fleet Radar — Fleet Oversight',
  description: "God's-eye fleet oversight for Ferrugia Fleet: live shared feed, source health, recommended zone, and financial pacing.",
};

interface SourceChipProps {
  source: SourceHealthItem;
}

export function SourceChip({ source }: SourceChipProps) {
  const getColor = (status: SourceHealthItem['status']) => {
    switch (status) {
      case 'healthy': return 'text-emerald-400 bg-emerald-950/60 border border-emerald-800/60';
      case 'stale': return 'text-amber-400 bg-amber-950/60 border border-amber-800/60';
      case 'permission_denied': return 'text-amber-400 bg-slate-800/60 border border-slate-700/60';
      case 'unavailable':
      default: return 'text-red-400 bg-red-950/60 border border-red-800/60';
    }
  };
  return (
    <span
      title={`${source.label} — ${source.status}${source.errorSummary ? ` (${source.errorSummary})` : ''}`}
      className={`flex items-center gap-1.5 px-2.5 py-1 rounded border ${getColor(source.status)} text-[10px] font-semibold`}
    >
      <span className="w-1.5 h-1.5 rounded-full" aria-hidden="true" />
      <span className="uppercase tracking-wider">{source.label}</span>
      <span className="font-mono opacity-80">{source.status}</span>
    </span>
  );
}

export default function FleetRadarPage() {
  const router = useRouter();
  const geo = useGeolocation();
  const shiftMgr = useShiftManager();

  const [session, setSession] = useState<SessionInfo | null>(null);
  const [settings, setSettings] = useState<DriverSettings>(DEFAULT_SETTINGS);
  const [ready, setReady] = useState(false);

  const [bestZone, setBestZone] = useState<ZoneOpportunity | null>(null);
  const [rankedZones, setRankedZones] = useState<ZoneOpportunity[]>([]);
  const [sourceHealth, setSourceHealth] = useState<SourceHealthItem[]>([]);
  const [liveData, setLiveData] = useState<SharedLiveData | null>(null);
  const [generatedAt, setGeneratedAt] = useState<string | undefined>(undefined);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSourceHealthOpen, setIsSourceHealthOpen] = useState(false);
  const hysteresisStateRef = useRef<HysteresisState | null>(null);

  // 1. Authenticate and gate to the fleet owner role.
  useEffect(() => {
    let mounted = true;
    async function init() {
      let sess: SessionInfo | null = null;
      try {
        const res = await fetch('/api/auth/session');
        if (res.ok) {
          const s = await res.json();
          if (s?.authenticated && s?.session) sess = s.session as SessionInfo;
        }
      } catch {
        // Unreachable / network: treat as unauthenticated.
      }
      if (!mounted) return;
      if (!sess) {
        router.push('/login');
        return;
      }
      setSession(sess);
      if (sess.role !== 'owner') {
        // Drivers land in the driver cockpit; only the owner sees the fleet radar.
        router.push('/');
        return;
      }
      try {
        const stored = await getDriverSettings();
        setSettings(stored);
      } catch {
        setSettings(DEFAULT_SETTINGS);
      }
      setReady(true);
    }
    init();
    return () => {
      mounted = false;
    };
  }, [router]);

  // 2. Fetch the shared live feed (public feeds only; private scoring inputs stay on-device).
  const fetchRecommendation = useCallback(async () => {
    if (!ready) return;
    setIsRefreshing(true);
    try {
      const res = await fetch('/api/live/recommendation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passengerExitLag: settings.passengerExitLagMinutes }),
      });
      if (res.status === 401) {
        router.push('/login');
        return;
      }
      if (!res.ok) throw new Error(`Live feed error: ${res.status}`);
      const data = await res.json();
      setBestZone(data.bestZone ?? null);
      setRankedZones(data.rankedZones ?? []);
      setSourceHealth(data.sourceHealth ?? []);
      setGeneratedAt(data.generatedAt);
      if (data.liveData) setLiveData(data.liveData);
    } catch (err) {
      console.error('Fleet Radar failed to load live feed:', err);
    } finally {
      setIsRefreshing(false);
    }
  }, [ready, router, settings.passengerExitLagMinutes]);

  useEffect(() => {
    if (ready) fetchRecommendation();
  }, [ready, fetchRecommendation]);

  // Recalculate when the tab returns to the foreground.
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') fetchRecommendation();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [fetchRecommendation]);

  // Fleet-wide weekly financial pacing from the observable driver's recorded shifts.
  const weeklyFares =
    shiftMgr.shiftsHistory.reduce((sum, s) => sum + s.passengerFares, 0) +
    (shiftMgr.activeShift?.passengerFares || 0);
  const weeklyMinutes =
    shiftMgr.shiftsHistory.reduce((sum, s) => sum + s.onlineDurationMinutes, 0) +
    shiftMgr.activeDurationMinutes;
  const weeklyProgress = calculateWeeklyProgress(weeklyFares, weeklyMinutes, settings);

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      router.push('/login');
      router.refresh();
    }
  };

  const allHealthy = sourceHealth.length > 0 && sourceHealth.every((s) => s.status === 'healthy');
  const anyUnavailable = sourceHealth.some((s) => s.status === 'unavailable');

  return (
    <div className="min-h-screen flex flex-col bg-[#0a0f1d]">
      <Navbar
        isShiftActive={shiftMgr.isShiftActive}
        activeDurationMinutes={shiftMgr.activeDurationMinutes}
        fatigueStatus={shiftMgr.fatigueStatus}
        gpsActive={geo.permissionStatus === 'granted' && !!geo.coords}
        isRefreshing={isRefreshing}
        session={session}
        onRefresh={fetchRecommendation}
        onOpenSourceHealth={() => setIsSourceHealthOpen(true)}
        onOpenSettings={() => {}}
        onOpenAdminInvites={() => {}}
        onLogout={handleLogout}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-4 py-4 space-y-4">
        {/* Header: Ferrugia Fleet Radar (god's-eye view) */}
        <section className="dashboard-card p-4 md:p-6 border-l-4 border-l-amber-500">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-8 h-8 rounded bg-gradient-to-br from-amber-600 to-orange-700 border border-amber-400/40 flex items-center justify-center font-bold text-white text-xs tracking-wider shadow-sm shrink-0">
              <Crown className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm md:text-base font-bold tracking-tight text-white truncate">
                Ferrugia Fleet Radar
              </h1>
              <p className="text-[10px] text-slate-400 hidden sm:block">
                Owner god's-eye view &middot; fleet-wide live oversight
              </p>
            </div>
            <span
              className={`px-2 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider ${
                allHealthy
                  ? 'text-emerald-300 bg-emerald-950/60 border border-emerald-800/60'
                  : anyUnavailable
                    ? 'text-red-300 bg-red-950/60 border border-red-800/60'
                    : 'text-amber-300 bg-amber-950/60 border border-amber-800/60'
              }`}
            >
              {sourceHealth.length > 0 ? (allHealthy ? 'All Feeds Live' : anyUnavailable ? 'Feed Outage' : 'Feed Degraded') : 'Scanning…'}
            </span>
          </div>
          <p className="text-xs text-slate-400 mb-3">
            Shared public feed: Open-Meteo &middot; TrafficMalta &middot; Malta Airport (MIA) &middot; Valletta Cruise Port &middot; VisitMalta Events.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span className="text-[10px] uppercase font-semibold">Sources:</span>
              {sourceHealth.map((source) => (
                <SourceChip key={source.name} source={source} />
              ))}
            </div>
            <div className="ml-auto flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsSourceHealthOpen(true)}
                className="flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 hover:text-white text-[10px] font-semibold transition"
                title="Source diagnostics"
              >
                <Activity className="w-3 h-3" /> Diagnostics
              </button>
              <button
                type="button"
                onClick={fetchRecommendation}
                disabled={isRefreshing}
                className="flex items-center gap-1 px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-500 border border-blue-500/40 text-white text-[10px] font-semibold transition disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${isRefreshing ? 'animate-spin' : ''}`} />
                <span>Refresh Feed</span>
              </button>
            </div>
          </div>
        </section>

        {/* Live external conditions across the Maltese Islands (shared fleet context) */}
        {liveData ? (
          <LiveConditionsBar
            weather={liveData.weather}
            traffic={liveData.traffic}
            airport={liveData.airport}
            cruise={liveData.cruise}
            events={liveData.events}
            onOpenArrivals={() => setIsSourceHealthOpen(true)}
          />
        ) : (
          <div className="dashboard-card p-8 text-center text-slate-400">
            <div className="w-8 h-8 rounded-full border-2 border-blue-500 border-t-transparent animate-spin mx-auto mb-2" />
            <p className="text-sm font-semibold text-slate-300">Loading fleet-wide live feed…</p>
          </div>
        )}

        {/* Fleet best repositioning zone (shared recommendation) */}
        {bestZone ? (
          <BestZoneHero
            bestZone={bestZone}
            isRefreshing={isRefreshing}
            isHysteresisLocked={false}
            settings={settings}
            onRefresh={fetchRecommendation}
            onImHere={() => {}}
            onOpenBoltHeat={() => setIsSourceHealthOpen(true)}
          />
        ) : null}

        {/* Financial pacing — fleet payout for the week */}
        <WeeklyFinancialCard
          progress={weeklyProgress}
          taxReservePercentage={settings.taxReservePercentage}
        />

        {/* Fleet node: active driver position, shift and fatigue */}
        <section className="dashboard-card p-4 md:p-5 border-l-4 border-l-blue-500">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <NavIcon className="w-4 h-4 text-blue-400" />
              <h3 className="text-sm font-bold text-white uppercase tracking-wider">Fleet Node — Active Driver</h3>
            </div>
            <Link
              href="/"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 hover:text-white text-[10px] font-semibold transition"
            >
              <NavIcon className="w-3 h-3" />
              Return to Driver Dashboard
            </Link>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[11px]">
            <div>
              <span className="text-slate-500 uppercase block">Position</span>
              <p className="font-mono text-slate-200">
                {geo.coords ? `${geo.coords.lat.toFixed(4)}, ${geo.coords.lng.toFixed(4)}` : 'Manual zone'}
              </p>
            </div>
            <div>
              <span className="text-slate-500 uppercase block">Active Shift</span>
              <p className={`font-mono ${shiftMgr.isShiftActive ? 'text-emerald-400' : 'text-slate-400'}`}>
                {shiftMgr.isShiftActive ? 'On shift' : 'Offline'}
              </p>
            </div>
            <div>
              <span className="text-slate-500 uppercase block">24h Work</span>
              <p className={`font-mono ${shiftMgr.fatigueStatus.level !== 'normal' ? 'text-amber-400' : 'text-slate-200'}`}>
                {(shiftMgr.fatigueStatus.minutesWorkedLast24Hours / 60).toFixed(1)} h
              </p>
            </div>
            <div>
              <span className="text-slate-500 uppercase block">Weekly Fares</span>
              <p className="font-mono text-slate-200">€{weeklyFares.toFixed(2)}</p>
            </div>
          </div>
          {shiftMgr.fatigueStatus.isApproachingLimit && shiftMgr.fatigueStatus.warningMessage && (
            <div className="mt-3 p-2.5 rounded bg-amber-950/50 border border-amber-800/50 text-amber-300 text-xs">
              <strong>{shiftMgr.fatigueStatus.level.toUpperCase().replace('_', ' ')}:</strong>{' '}
              {shiftMgr.fatigueStatus.warningMessage}
            </div>
          )}
        </section>
      </main>

      <SourceHealthModal
        isOpen={isSourceHealthOpen}
        sources={sourceHealth}
        onClose={() => setIsSourceHealthOpen(false)}
      />

      <DisclaimerFooter lastUpdatedIso={generatedAt} />
    </div>
  );
}

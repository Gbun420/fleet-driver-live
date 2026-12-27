'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { Navbar, SessionInfo } from '@/components/Navbar';
import { BestZoneHero } from '@/components/BestZoneHero';
import { LiveConditionsBar } from '@/components/LiveConditionsBar';
import { RankedZoneList } from '@/components/RankedZoneList';
import { LiveMap } from '@/components/LiveMap';
import { ShiftPanel } from '@/components/ShiftPanel';
import { WeeklyFinancialCard } from '@/components/WeeklyFinancialCard';
import { BoltHeatModal } from '@/components/BoltHeatModal';
import { SourceHealthModal } from '@/components/SourceHealthModal';
import { SettingsModal } from '@/components/SettingsModal';
import { AdminInvitesModal } from '@/components/AdminInvitesModal';
import { ArrivalsDrawerModal, ArrivalsTab } from '@/components/ArrivalsDrawerModal';
import { DisclaimerFooter } from '@/components/DisclaimerFooter';
import { useGeolocation } from '@/lib/hooks/useGeolocation';
import { useShiftManager } from '@/lib/hooks/useShiftManager';
import {
  ZoneId,
  ZoneOpportunity,
  DriverSettings,
  SourceHealthItem,
  WeatherData,
  TrafficData,
  AirportData,
  CruiseData,
  EventsData,
  BoltHeatLevel,
  ManualBoltHeatObservation,
} from '@/types/domain';
import { DEFAULT_SETTINGS } from '@/config/constants';
import {
  getDriverSettings,
  saveDriverSettings,
  saveBoltHeatObservation,
  getRecentBoltHeatObservations,
} from '@/lib/storage/db';
import { calculateWeeklyProgress } from '@/lib/engine/finance';
import { HysteresisState } from '@/lib/engine/hysteresis';
import { getZoneById, ALL_ZONE_IDS, MALTA_ZONES } from '@/config/zones';

export default function FleetDriverLiveDashboard() {
  const router = useRouter();
  const geo = useGeolocation();
  const shiftMgr = useShiftManager();

  const [session, setSession] = useState<SessionInfo | null>(null);
  const [settings, setSettings] = useState<DriverSettings>(DEFAULT_SETTINGS);
  const [bestZone, setBestZone] = useState<ZoneOpportunity | null>(null);
  const [rankedZones, setRankedZones] = useState<ZoneOpportunity[]>([]);
  const [selectedZoneId, setSelectedZoneId] = useState<ZoneId>('sliema-gzira');
  const [manualZoneOverride, setManualZoneOverride] = useState<ZoneId | null>(null);
  const [isHysteresisLocked, setIsHysteresisLocked] = useState(false);
  const [switchReason, setSwitchReason] = useState<string | undefined>(undefined);
  const hysteresisStateRef = useRef<HysteresisState | null>(null);
  const [lastGeneratedAt, setLastGeneratedAt] = useState<string | undefined>(undefined);

  // Live condition summaries for the quick bar
  const [weatherData, setWeatherData] = useState<WeatherData>({
    status: 'unavailable',
    temperatureC: null,
    precipitationMm: null,
    rainMm: null,
    precipitationProbability: null,
    weatherCode: null,
    windSpeedKmh: null,
    forecastNext3HoursRainMm: null,
    fetchedAt: new Date().toISOString(),
    source: 'Open-Meteo',
  });
  const [trafficData, setTrafficData] = useState<TrafficData>({
    status: 'unavailable',
    zones: {} as TrafficData['zones'],
    fetchedAt: new Date().toISOString(),
    source: 'TrafficMalta',
  });
  const [airportData, setAirportData] = useState<AirportData>({
    status: 'unavailable',
    arrivalsNext30Min: 0,
    arrivalsNext60Min: 0,
    arrivalsNext90Min: 0,
    recentLandedPassengersExitingNow: 0,
    pressureIndex: 0,
    flights: [],
    fetchedAt: new Date().toISOString(),
    source: 'Malta Airport (MIA)',
  });
  const [cruiseData, setCruiseData] = useState<CruiseData>({
    status: 'unavailable',
    shipsInPortNow: 0,
    disembarkingNow: 0,
    arrivingNext4Hours: 0,
    estimatedPassengersInWindow: 0,
    pressureIndex: 0,
    arrivals: [],
    fetchedAt: new Date().toISOString(),
    source: 'Valletta Cruise Port',
  });
  const [eventsData, setEventsData] = useState<EventsData>({
    status: 'unavailable',
    events: [],
    fetchedAt: new Date().toISOString(),
    source: 'VisitMalta',
  });

  const [sourceHealth, setSourceHealth] = useState<SourceHealthItem[]>([]);
  const [boltHeatObservations, setBoltHeatObservations] = useState<ManualBoltHeatObservation[]>([]);

  // UI Modals & Drawers
  const [isBoltHeatModalOpen, setIsBoltHeatModalOpen] = useState(false);
  const [isSourceHealthModalOpen, setIsSourceHealthModalOpen] = useState(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [isAdminInvitesModalOpen, setIsAdminInvitesModalOpen] = useState(false);
  const [isArrivalsDrawerOpen, setIsArrivalsDrawerOpen] = useState(false);
  const [arrivalsDrawerTab, setArrivalsDrawerTab] = useState<ArrivalsTab>('airport');
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Load Session, Settings, and Bolt heat observations on startup
  useEffect(() => {
    async function loadInitial() {
      try {
        const res = await fetch('/api/auth/session');
        if (res.ok) {
          const s = await res.json();
          if (s?.authenticated && s?.session) {
            setSession(s.session);
          } else {
            router.push('/login');
            return;
          }
        }
      } catch {
        // Proxy handles unauthenticated navigation; ignore transient error here
      }

      const storedSettings = await getDriverSettings();
      setSettings(storedSettings);
      const recentHeat = await getRecentBoltHeatObservations(20);
      setBoltHeatObservations(recentHeat);
    }
    loadInitial();
  }, [router]);

  // Fetch live recommendation from backend route handler
  const fetchRecommendation = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const recentHeat = await getRecentBoltHeatObservations(20);
      setBoltHeatObservations(recentHeat);

      const effectiveManualZone =
        manualZoneOverride ?? (geo.coords ? undefined : geo.effectiveZoneId);

      const payload = {
        driverLocation: manualZoneOverride ? null : geo.coords,
        manualZoneId: effectiveManualZone,
        boltHeatObservations: recentHeat,
        shifts: shiftMgr.shiftsHistory,
        hysteresisState: hysteresisStateRef.current,
        hysteresisThreshold: settings.hysteresisThresholdPoints,
        passengerExitLag: settings.passengerExitLagMinutes,
      };

      const response = await fetch('/api/live/recommendation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (response.status === 401) {
        router.push('/login');
        return;
      }

      if (!response.ok) {
        throw new Error(`Recommendation endpoint error: ${response.status}`);
      }

      const data = await response.json();
      setBestZone(data.bestZone);
      setRankedZones(data.rankedZones || []);
      setSelectedZoneId(data.bestZone?.zoneId || 'sliema-gzira');
      setIsHysteresisLocked(Boolean(data.isHysteresisLocked));
      setSwitchReason(data.switchReason);
      hysteresisStateRef.current = data.updatedHysteresisState ?? null;
      setLastGeneratedAt(data.generatedAt);

      if (data.sourceHealth) {
        setSourceHealth(data.sourceHealth);
      }

      // Consume liveData directly from /api/live/recommendation (no redundant GETs)
      if (data.liveData) {
        if (data.liveData.weather) setWeatherData(data.liveData.weather);
        if (data.liveData.traffic) setTrafficData(data.liveData.traffic);
        if (data.liveData.airport) setAirportData(data.liveData.airport);
        if (data.liveData.cruise) setCruiseData(data.liveData.cruise);
        if (data.liveData.events) setEventsData(data.liveData.events);
      }
    } catch (err) {
      console.error('Failed to fetch recommendation:', err);
    } finally {
      setIsRefreshing(false);
    }
  }, [
    geo.coords,
    geo.effectiveZoneId,
    manualZoneOverride,
    shiftMgr.shiftsHistory,
    settings.hysteresisThresholdPoints,
    settings.passengerExitLagMinutes,
    router,
  ]);

  // Initial trigger
  useEffect(() => {
    fetchRecommendation();
  }, [fetchRecommendation]);

  // Recalculate when tab returns to foreground
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        fetchRecommendation();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [fetchRecommendation]);

  // Calculate weekly stats from completed shifts and active shift
  const weeklyFares =
    shiftMgr.shiftsHistory.reduce((sum, s) => sum + s.passengerFares, 0) +
    (shiftMgr.activeShift?.passengerFares || 0);
  const weeklyMinutes =
    shiftMgr.shiftsHistory.reduce((sum, s) => sum + s.onlineDurationMinutes, 0) +
    shiftMgr.activeDurationMinutes;
  const weeklyProgress = calculateWeeklyProgress(weeklyFares, weeklyMinutes, settings);

  // Handlers
  const handleSaveSettings = async (newSettings: DriverSettings) => {
    await saveDriverSettings(newSettings);
    setSettings(newSettings);
  };

  const handleReportBoltHeat = async (zoneId: ZoneId, level: BoltHeatLevel) => {
    const obs: ManualBoltHeatObservation = {
      id: `heat-${Date.now()}`,
      zoneId,
      level,
      timestamp: new Date().toISOString(),
    };
    await saveBoltHeatObservation(obs);
    setBoltHeatObservations((prev) => [obs, ...prev]);
    fetchRecommendation();
  };

  const handleImHere = (zoneId: ZoneId) => {
    geo.setManualZone(zoneId);
    setManualZoneOverride(zoneId);
    setSelectedZoneId(zoneId);
  };

  const handleOpenArrivals = (tab: ArrivalsTab) => {
    setArrivalsDrawerTab(tab);
    setIsArrivalsDrawerOpen(true);
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      router.push('/login');
      router.refresh();
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#0a0f1d]">
      <Navbar
        isShiftActive={shiftMgr.isShiftActive}
        activeDurationMinutes={shiftMgr.activeDurationMinutes}
        fatigueStatus={shiftMgr.fatigueStatus}
        gpsActive={geo.permissionStatus === 'granted' && !!geo.coords && !manualZoneOverride}
        isRefreshing={isRefreshing}
        session={session}
        onRefresh={fetchRecommendation}
        onOpenSourceHealth={() => setIsSourceHealthModalOpen(true)}
        onOpenSettings={() => setIsSettingsModalOpen(true)}
        onOpenAdminInvites={() => setIsAdminInvitesModalOpen(true)}
        onLogout={handleLogout}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-4 py-4 space-y-4">
        {/* Manual Zone Pin Banner (when "I'm Here" is used while GPS is active) */}
        {manualZoneOverride && geo.coords && (
          <div className="bg-blue-950/60 border border-blue-800/80 rounded-lg p-3 text-xs flex flex-wrap items-center justify-between gap-2">
            <span className="text-blue-200">
              <strong>Pinned Position:</strong> Calculating from{' '}
              <strong>{getZoneById(manualZoneOverride).name}</strong>.
            </span>
            <button
              type="button"
              onClick={() => setManualZoneOverride(null)}
              className="px-2.5 py-1 rounded bg-blue-800 hover:bg-blue-700 text-white text-[11px] font-semibold transition"
            >
              Return to Live GPS
            </button>
          </div>
        )}

        {/* GPS Denied Fallback Selector */}
        {geo.permissionStatus === 'denied' && (
          <div className="bg-amber-950/60 border border-amber-800/80 rounded-lg p-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="text-amber-200">
              <strong>GPS Denied:</strong> Operating using manual zone selection (
              {getZoneById(geo.effectiveZoneId).name}).
            </span>
            <div className="flex items-center gap-2">
              <span className="text-slate-400">Change Zone:</span>
              <select
                value={geo.manualZoneId || geo.effectiveZoneId}
                onChange={(e) => {
                  const zid = e.target.value as ZoneId;
                  geo.setManualZone(zid);
                  setManualZoneOverride(zid);
                }}
                className="bg-slate-900 border border-slate-700 text-white rounded px-2 py-1 text-xs"
              >
                {ALL_ZONE_IDS.map((zid) => (
                  <option key={zid} value={zid}>
                    {MALTA_ZONES[zid].name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {/* 1. Best Zone Now (Hero Component) */}
        {bestZone ? (
          <BestZoneHero
            bestZone={bestZone}
            isRefreshing={isRefreshing}
            isHysteresisLocked={isHysteresisLocked}
            switchReason={switchReason}
            settings={settings}
            onRefresh={fetchRecommendation}
            onImHere={handleImHere}
            onOpenBoltHeat={() => setIsBoltHeatModalOpen(true)}
          />
        ) : (
          <div className="dashboard-card p-8 text-center text-slate-400">
            <div className="w-8 h-8 rounded-full border-2 border-blue-500 border-t-transparent animate-spin mx-auto mb-2" />
            <p className="text-sm font-semibold text-slate-300">
              Calculating optimal repositioning zone...
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Combining Open-Meteo, TrafficMalta, MIA Arrivals, Cruise Port, and historical priors
            </p>
          </div>
        )}

        {/* 2. Live External Conditions Bar */}
        <LiveConditionsBar
          weather={weatherData}
          traffic={trafficData}
          airport={airportData}
          cruise={cruiseData}
          events={eventsData}
          onOpenArrivals={handleOpenArrivals}
        />

        {/* 3. Shift Management Panel & 12h Safety Tracker */}
        <ShiftPanel
          activeShift={shiftMgr.activeShift}
          activeDurationMinutes={shiftMgr.activeDurationMinutes}
          fatigueStatus={shiftMgr.fatigueStatus}
          settings={settings}
          defaultZoneId={bestZone?.zoneId || 'sliema-gzira'}
          onStartShift={shiftMgr.startShift}
          onAddFare={shiftMgr.addFare}
          onEndShift={shiftMgr.endShift}
        />

        {/* 4. Weekly Financial Dashboard */}
        <WeeklyFinancialCard
          progress={weeklyProgress}
          taxReservePercentage={settings.taxReservePercentage}
        />

        {/* 5. Ranked Zones List */}
        {rankedZones.length > 0 && (
          <RankedZoneList
            zones={rankedZones}
            selectedZoneId={selectedZoneId}
            onSelectZone={(zid) => setSelectedZoneId(zid)}
          />
        )}

        {/* 6. Interactive Operations Map */}
        <LiveMap
          driverLocation={geo.coords}
          rankedZones={rankedZones}
          selectedZoneId={selectedZoneId}
          onSelectZone={(zid) => setSelectedZoneId(zid)}
        />
      </main>

      {/* Modals */}
      <BoltHeatModal
        isOpen={isBoltHeatModalOpen}
        currentZoneId={bestZone?.zoneId || 'sliema-gzira'}
        activeObservations={boltHeatObservations}
        onClose={() => setIsBoltHeatModalOpen(false)}
        onSubmit={handleReportBoltHeat}
      />

      <SourceHealthModal
        isOpen={isSourceHealthModalOpen}
        sources={sourceHealth}
        onClose={() => setIsSourceHealthModalOpen(false)}
      />

      <SettingsModal
        isOpen={isSettingsModalOpen}
        settings={settings}
        onClose={() => setIsSettingsModalOpen(false)}
        onSaveSettings={handleSaveSettings}
        onDataImported={() => {
          shiftMgr.refreshHistory();
          fetchRecommendation();
        }}
      />

      <ArrivalsDrawerModal
        isOpen={isArrivalsDrawerOpen}
        initialTab={arrivalsDrawerTab}
        airport={airportData}
        cruise={cruiseData}
        settings={settings}
        onClose={() => setIsArrivalsDrawerOpen(false)}
      />

      {session?.role === 'owner' && (
        <AdminInvitesModal
          isOpen={isAdminInvitesModalOpen}
          onClose={() => setIsAdminInvitesModalOpen(false)}
        />
      )}

      <DisclaimerFooter lastUpdatedIso={lastGeneratedAt} />
    </div>
  );
}

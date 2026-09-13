'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Navbar } from '@/components/Navbar';
import { BestZoneHero } from '@/components/BestZoneHero';
import { LiveConditionsBar } from '@/components/LiveConditionsBar';
import { RankedZoneList } from '@/components/RankedZoneList';
import { LiveMap } from '@/components/LiveMap';
import { ShiftPanel } from '@/components/ShiftPanel';
import { WeeklyFinancialCard } from '@/components/WeeklyFinancialCard';
import { BoltHeatModal } from '@/components/BoltHeatModal';
import { SourceHealthModal } from '@/components/SourceHealthModal';
import { SettingsModal } from '@/components/SettingsModal';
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
  EventsData,
  BoltHeatLevel,
  ManualBoltHeatObservation,
} from '@/types/domain';
import { DEFAULT_SETTINGS } from '@/config/constants';
import { getDriverSettings, saveDriverSettings, saveBoltHeatObservation, getRecentBoltHeatObservations } from '@/lib/storage/db';
import { calculateWeeklyProgress } from '@/lib/engine/finance';
import { HysteresisState } from '@/lib/engine/hysteresis';
import { getZoneById } from '@/config/zones';

export default function FleetDriverLiveDashboard() {
  const geo = useGeolocation();
  const shiftMgr = useShiftManager();

  const [settings, setSettings] = useState<DriverSettings>(DEFAULT_SETTINGS);
  const [bestZone, setBestZone] = useState<ZoneOpportunity | null>(null);
  const [rankedZones, setRankedZones] = useState<ZoneOpportunity[]>([]);
  const [selectedZoneId, setSelectedZoneId] = useState<ZoneId>('sliema-gzira');
  const [isHysteresisLocked, setIsHysteresisLocked] = useState(false);
  const [switchReason, setSwitchReason] = useState<string | undefined>(undefined);
  const [hysteresisState, setHysteresisState] = useState<HysteresisState | null>(null);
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
    zones: {} as any,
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
  const [eventsData, setEventsData] = useState<EventsData>({
    status: 'unavailable',
    events: [],
    fetchedAt: new Date().toISOString(),
    source: 'VisitMalta',
  });

  const [sourceHealth, setSourceHealth] = useState<SourceHealthItem[]>([]);
  const [boltHeatObservations, setBoltHeatObservations] = useState<ManualBoltHeatObservation[]>([]);

  // UI Modals
  const [isBoltHeatModalOpen, setIsBoltHeatModalOpen] = useState(false);
  const [isSourceHealthModalOpen, setIsSourceHealthModalOpen] = useState(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Load Settings and Bolt heat observations from IndexedDB on startup
  useEffect(() => {
    async function loadConfig() {
      const storedSettings = await getDriverSettings();
      setSettings(storedSettings);
      const recentHeat = await getRecentBoltHeatObservations(20);
      setBoltHeatObservations(recentHeat);
    }
    loadConfig();
  }, []);

  // Fetch live recommendation from backend route handler
  const fetchRecommendation = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const recentHeat = await getRecentBoltHeatObservations(20);
      setBoltHeatObservations(recentHeat);

      const payload = {
        driverLocation: geo.coords,
        manualZoneId: geo.coords ? undefined : geo.effectiveZoneId,
        boltHeatObservations: recentHeat,
        shifts: shiftMgr.shiftsHistory,
        hysteresisState,
        hysteresisThreshold: settings.hysteresisThresholdPoints,
        passengerExitLag: settings.passengerExitLagMinutes,
      };

      const response = await fetch('/api/live/recommendation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        throw new Error(`Recommendation endpoint error: ${response.status}`);
      }

      const data = await response.json();
      setBestZone(data.bestZone);
      setRankedZones(data.rankedZones);
      setSelectedZoneId(data.bestZone?.zoneId || 'sliema-gzira');
      setIsHysteresisLocked(data.isHysteresisLocked);
      setSwitchReason(data.switchReason);
      setHysteresisState(data.updatedHysteresisState);
      setLastGeneratedAt(data.generatedAt);
      if (data.sourceHealth) {
        setSourceHealth(data.sourceHealth);
      }

      // Concurrently update live condition card states from individual routes for freshness
      fetch('/api/live/weather').then((r) => r.json()).then((w) => w?.data && setWeatherData(w.data)).catch(() => {});
      fetch('/api/live/traffic').then((r) => r.json()).then((t) => t?.data && setTrafficData(t.data)).catch(() => {});
      fetch(`/api/live/airport?passengerExitLag=${settings.passengerExitLagMinutes}`).then((r) => r.json()).then((a) => a?.data && setAirportData(a.data)).catch(() => {});
      fetch('/api/live/events').then((r) => r.json()).then((e) => e?.data && setEventsData(e.data)).catch(() => {});

    } catch (err) {
      console.error('Failed to fetch recommendation:', err);
    } finally {
      setIsRefreshing(false);
    }
  }, [
    geo.coords,
    geo.effectiveZoneId,
    shiftMgr.shiftsHistory,
    hysteresisState,
    settings.hysteresisThresholdPoints,
    settings.passengerExitLagMinutes,
  ]);

  // Initial trigger
  useEffect(() => {
    fetchRecommendation();
  }, [fetchRecommendation]);

  // Recalculate if tab returns to foreground and cached state is older than 2 minutes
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
  const weeklyFares = shiftMgr.shiftsHistory.reduce((sum, s) => sum + s.passengerFares, 0) + (shiftMgr.activeShift?.passengerFares || 0);
  const weeklyMinutes = shiftMgr.shiftsHistory.reduce((sum, s) => sum + s.onlineDurationMinutes, 0) + shiftMgr.activeDurationMinutes;
  const weeklyProgress = calculateWeeklyProgress(weeklyFares, weeklyMinutes, settings);

  // Handlers
  const handleSaveSettings = async (newSettings: DriverSettings) => {
    await saveDriverSettings(newSettings);
    setSettings(newSettings);
    fetchRecommendation();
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
    setSelectedZoneId(zoneId);
    fetchRecommendation();
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#0a0f1d]">
      <Navbar
        isShiftActive={shiftMgr.isShiftActive}
        activeDurationMinutes={shiftMgr.activeDurationMinutes}
        fatigueStatus={shiftMgr.fatigueStatus}
        gpsActive={geo.permissionStatus === 'granted' && !!geo.coords}
        isRefreshing={isRefreshing}
        onRefresh={fetchRecommendation}
        onOpenSourceHealth={() => setIsSourceHealthModalOpen(true)}
        onOpenSettings={() => setIsSettingsModalOpen(true)}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-4 py-4 space-y-4">
        {/* GPS Denied Fallback Selector */}
        {geo.permissionStatus === 'denied' && (
          <div className="bg-amber-950/60 border border-amber-800/80 rounded-lg p-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="text-amber-200">
              <strong>GPS Denied:</strong> Operating using manual zone selection ({getZoneById(geo.effectiveZoneId).name}).
            </span>
            <div className="flex items-center gap-2">
              <span className="text-slate-400">Change Zone:</span>
              <select
                value={geo.manualZoneId || geo.effectiveZoneId}
                onChange={(e) => {
                  geo.setManualZone(e.target.value as ZoneId);
                  fetchRecommendation();
                }}
                className="bg-slate-900 border border-slate-700 text-white rounded px-2 py-1 text-xs"
              >
                {Object.values(getZoneById).length > 0}
                {rankedZones.map((z) => (
                  <option key={z.zoneId} value={z.zoneId}>
                    {z.zoneName}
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
            <p className="text-sm font-semibold text-slate-300">Calculating optimal repositioning zone...</p>
            <p className="text-xs text-slate-500 mt-1">Combining Open-Meteo, TrafficMalta, MIA Arrivals, and historical priors</p>
          </div>
        )}

        {/* 2. Live External Conditions Bar */}
        <LiveConditionsBar
          weather={weatherData}
          traffic={trafficData}
          airport={airportData}
          events={eventsData}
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

      <DisclaimerFooter lastUpdatedIso={lastGeneratedAt} />
    </div>
  );
}

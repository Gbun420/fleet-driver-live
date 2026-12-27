'use client';

import React, { useEffect, useState } from 'react';
import {
  X,
  Plane,
  Ship,
  Clock,
  Navigation,
  Users,
  AlertCircle,
  CheckCircle2,
  Timer,
} from 'lucide-react';
import { AirportData, CruiseData, DriverSettings } from '@/types/domain';
import { MALTA_ZONES } from '@/config/zones';

export type ArrivalsTab = 'airport' | 'cruise';

interface ArrivalsDrawerModalProps {
  isOpen: boolean;
  initialTab: ArrivalsTab;
  airport: AirportData;
  cruise: CruiseData;
  settings: DriverSettings;
  onClose: () => void;
}

function formatMaltaHHMM(iso?: string): string {
  if (!iso) return '--:--';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--:--';
  return d.toLocaleTimeString('en-GB', {
    timeZone: 'Europe/Malta',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function addMinutesMaltaHHMM(iso: string | undefined, minutes: number): string {
  if (!iso) return '--:--';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--:--';
  const shifted = new Date(d.getTime() + minutes * 60_000);
  return shifted.toLocaleTimeString('en-GB', {
    timeZone: 'Europe/Malta',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function buildNavUrl(lat: number, lng: number, provider: DriverSettings['preferredNavigation']): string {
  if (provider === 'waze') return `https://waze.com/ul?ll=${lat},${lng}&navigate=yes`;
  if (provider === 'apple') return `maps://?daddr=${lat},${lng}`;
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
}

export const ArrivalsDrawerModal: React.FC<ArrivalsDrawerModalProps> = ({
  isOpen,
  initialTab,
  airport,
  cruise,
  settings,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<ArrivalsTab>(initialTab);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  if (!isOpen) return null;

  const miaHotspot = MALTA_ZONES['airport-luqa']?.hotspots?.[0];
  const cruiseHotspot = MALTA_ZONES['valletta-floriana']?.hotspots?.[0];
  const exitLag = settings.passengerExitLagMinutes || 25;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4">
      <div className="bg-[#111a2e] border border-slate-700 rounded-t-2xl sm:rounded-xl max-w-2xl w-full p-5 shadow-2xl relative max-h-[88vh] flex flex-col">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-slate-400 hover:text-white p-1 rounded transition"
          aria-label="Close arrivals drawer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="flex items-center gap-2.5 pb-3 border-b border-slate-800 pr-8">
          <div className="p-2 rounded-lg bg-indigo-950/80 border border-indigo-800 text-indigo-300">
            {activeTab === 'airport' ? <Plane className="w-5 h-5" /> : <Ship className="w-5 h-5" />}
          </div>
          <div>
            <h3 className="text-base font-bold text-white">Flights &amp; Cruise Arrivals</h3>
            <p className="text-xs text-slate-400">
              Exact landing times, +{exitLag}m exit-lag pickup windows, and Valletta berthings
            </p>
          </div>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-slate-950/80 border border-slate-800 my-3 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('airport')}
            className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-md text-xs font-semibold transition ${
              activeTab === 'airport'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Plane className="w-3.5 h-3.5" />
            <span>Airport (MIA)</span>
            <span className="font-mono text-[10px] px-1.5 py-0.2 rounded bg-black/25">
              {airport.flights.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('cruise')}
            className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-md text-xs font-semibold transition ${
              activeTab === 'cruise'
                ? 'bg-cyan-600 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Ship className="w-3.5 h-3.5" />
            <span>Cruise Liners</span>
            <span className="font-mono text-[10px] px-1.5 py-0.2 rounded bg-black/25">
              {cruise.arrivals.length}
            </span>
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="overflow-y-auto flex-1 space-y-3 pr-0.5">
          {activeTab === 'airport' ? (
            <>
              {/* Airport Summary Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="p-2.5 rounded-lg bg-slate-900/60 border border-slate-800">
                  <span className="text-[10px] uppercase text-slate-400 block">Next 30m / 60m</span>
                  <span className="font-mono font-bold text-white text-sm">
                    {airport.arrivalsNext30Min} / {airport.arrivalsNext60Min}
                  </span>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-900/60 border border-slate-800">
                  <span className="text-[10px] uppercase text-slate-400 block">Exiting Now</span>
                  <span className="font-mono font-bold text-emerald-400 text-sm">
                    {airport.recentLandedPassengersExitingNow} flight(s)
                  </span>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-900/60 border border-slate-800">
                  <span className="text-[10px] uppercase text-slate-400 block">Pressure Index</span>
                  <span className="font-mono font-bold text-indigo-300 text-sm">
                    {airport.pressureIndex}/100
                  </span>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-900/60 border border-slate-800 flex items-center justify-between">
                  <div>
                    <span className="text-[10px] uppercase text-slate-400 block">Staging</span>
                    <span className="text-[11px] font-semibold text-white">MIA Arrivals</span>
                  </div>
                  {miaHotspot && (
                    <a
                      href={buildNavUrl(miaHotspot.lat, miaHotspot.lng, settings.preferredNavigation)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1.5 rounded bg-blue-600 hover:bg-blue-500 text-white transition"
                      title="Navigate to MIA Arrivals Pick-up Area"
                    >
                      <Navigation className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              </div>

              {/* Flights List */}
              {airport.status === 'unavailable' || airport.flights.length === 0 ? (
                <div className="p-6 rounded-lg bg-slate-900/40 border border-slate-800 text-center space-y-1.5">
                  <AlertCircle className="w-5 h-5 text-slate-400 mx-auto" />
                  <p className="text-xs font-semibold text-slate-300">
                    {airport.status === 'unavailable'
                      ? 'Live MIA flight feed is currently unavailable'
                      : 'No upcoming flight arrivals in the current window'}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Source: {airport.source} ({airport.status})
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {airport.flights.map((f, idx) => {
                    const effectiveArrival = f.actualArrival || f.estimatedArrival || f.scheduledArrival;
                    const pickupTime = addMinutesMaltaHHMM(effectiveArrival, exitLag);
                    const landingTime = formatMaltaHHMM(effectiveArrival);

                    return (
                      <div
                        key={`${f.flightNumber}-${idx}`}
                        className="p-3 rounded-lg bg-slate-900/60 border border-slate-800/80 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-xs text-white">
                              {f.flightNumber}
                            </span>
                            <span className="text-xs text-slate-300 truncate">{f.origin}</span>
                            <span
                              className={`text-[10px] px-1.5 py-0.5 rounded uppercase font-semibold ${
                                f.status === 'landed'
                                  ? 'bg-emerald-950 text-emerald-300 border border-emerald-800/70'
                                  : f.status === 'delayed'
                                  ? 'bg-amber-950 text-amber-300 border border-amber-800/70'
                                  : f.status === 'cancelled'
                                  ? 'bg-red-950 text-red-300 border border-red-800/70'
                                  : 'bg-blue-950 text-blue-300 border border-blue-800/70'
                              }`}
                            >
                              {f.status}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 mt-1 flex items-center gap-3 font-mono">
                            <span className="flex items-center gap-1">
                              <Clock className="w-3 h-3 text-slate-500" />
                              Land: <strong className="text-slate-200">{landingTime}</strong>
                            </span>
                            {f.delayMinutes ? (
                              <span className="text-amber-400">+{f.delayMinutes}m delay</span>
                            ) : null}
                          </div>
                        </div>

                        <div className="text-right shrink-0 bg-indigo-950/50 border border-indigo-800/60 rounded-lg px-2.5 py-1.5">
                          <span className="text-[9px] uppercase tracking-wider text-indigo-300 block font-semibold">
                            Pickup Window (+{exitLag}m)
                          </span>
                          <span className="font-mono font-bold text-sm text-white flex items-center justify-end gap-1">
                            <Timer className="w-3.5 h-3.5 text-indigo-400" />
                            {pickupTime}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <>
              {/* Cruise Summary Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="p-2.5 rounded-lg bg-slate-900/60 border border-slate-800">
                  <span className="text-[10px] uppercase text-slate-400 block">In Port Now</span>
                  <span className="font-mono font-bold text-white text-sm">
                    {cruise.shipsInPortNow} ship(s)
                  </span>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-900/60 border border-slate-800">
                  <span className="text-[10px] uppercase text-slate-400 block">Disembarking</span>
                  <span className="font-mono font-bold text-cyan-300 text-sm">
                    {cruise.disembarkingNow} active
                  </span>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-900/60 border border-slate-800">
                  <span className="text-[10px] uppercase text-slate-400 block">Est. Pax Window</span>
                  <span className="font-mono font-bold text-emerald-400 text-sm">
                    {cruise.estimatedPassengersInWindow.toLocaleString()}
                  </span>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-900/60 border border-slate-800 flex items-center justify-between">
                  <div>
                    <span className="text-[10px] uppercase text-slate-400 block">Pinto Wharf</span>
                    <span className="text-[11px] font-semibold text-white">Cruise Port</span>
                  </div>
                  {cruiseHotspot && (
                    <a
                      href={buildNavUrl(cruiseHotspot.lat, cruiseHotspot.lng, settings.preferredNavigation)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1.5 rounded bg-cyan-600 hover:bg-cyan-500 text-white transition"
                      title="Navigate to Valletta Waterfront / Pinto Wharf"
                    >
                      <Navigation className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              </div>

              {/* Cruise Arrivals List */}
              {cruise.status === 'unavailable' || cruise.arrivals.length === 0 ? (
                <div className="p-6 rounded-lg bg-slate-900/40 border border-slate-800 text-center space-y-1.5">
                  <AlertCircle className="w-5 h-5 text-slate-400 mx-auto" />
                  <p className="text-xs font-semibold text-slate-300">
                    {cruise.status === 'unavailable'
                      ? 'Valletta Cruise Port schedule is currently unavailable'
                      : 'No cruise liners scheduled in the current window'}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Source: {cruise.source} ({cruise.status})
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {cruise.arrivals.map((ship) => (
                    <div
                      key={ship.id}
                      className="p-3 rounded-lg bg-slate-900/60 border border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-xs text-white">
                            {ship.vesselName}
                          </span>
                          {ship.cruiseLine && (
                            <span className="text-[11px] text-slate-400">{ship.cruiseLine}</span>
                          )}
                          <span
                            className={`text-[10px] px-1.5 py-0.5 rounded uppercase font-semibold inline-flex items-center gap-1 ${
                              ship.status === 'disembarking'
                                ? 'bg-cyan-950 text-cyan-300 border border-cyan-800/70'
                                : ship.status === 'berthed'
                                ? 'bg-emerald-950 text-emerald-300 border border-emerald-800/70'
                                : ship.status === 'cancelled'
                                ? 'bg-red-950 text-red-300 border border-red-800/70'
                                : 'bg-blue-950 text-blue-300 border border-blue-800/70'
                            }`}
                          >
                            {ship.status === 'disembarking' && <CheckCircle2 className="w-2.5 h-2.5" />}
                            {ship.status}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono">
                          <span>Berth: <strong className="text-slate-200">{ship.berth || 'Pinto Wharf'}</strong></span>
                          <span>Arr: <strong className="text-slate-200">{formatMaltaHHMM(ship.arrivalTime)}</strong></span>
                          {ship.departureTime && (
                            <span>Dep: <strong className="text-slate-200">{formatMaltaHHMM(ship.departureTime)}</strong></span>
                          )}
                        </div>
                      </div>

                      {ship.passengerCapacity && (
                        <div className="shrink-0 bg-cyan-950/40 border border-cyan-800/60 rounded-lg px-2.5 py-1.5 text-right">
                          <span className="text-[9px] uppercase text-cyan-300 block font-semibold">
                            Capacity
                          </span>
                          <span className="font-mono font-bold text-xs text-white flex items-center justify-end gap-1">
                            <Users className="w-3 h-3 text-cyan-400" />
                            {ship.passengerCapacity.toLocaleString()}
                          </span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        <div className="mt-4 pt-3 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-500 shrink-0">
          <span>Times shown in Europe/Malta</span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

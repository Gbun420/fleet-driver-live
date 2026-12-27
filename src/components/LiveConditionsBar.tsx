'use client';

import React from 'react';
import {
  CloudRain,
  Car,
  Plane,
  Ship,
  Calendar,
  Info,
  ChevronRight,
} from 'lucide-react';
import { WeatherData, TrafficData, AirportData, CruiseData, EventsData } from '@/types/domain';
import { ArrivalsTab } from '@/components/ArrivalsDrawerModal';

interface LiveConditionsBarProps {
  weather: WeatherData;
  traffic: TrafficData;
  airport: AirportData;
  cruise: CruiseData;
  events: EventsData;
  onOpenArrivals: (tab: ArrivalsTab) => void;
}

export const LiveConditionsBar: React.FC<LiveConditionsBarProps> = ({
  weather,
  traffic,
  airport,
  cruise,
  events,
  onOpenArrivals,
}) => {
  // Summarize traffic congestion across zones
  const trafficZones = Object.values(traffic.zones || {});
  const gridlockCount = trafficZones.filter((z) => z.status === 'severe_gridlock').length;
  const congestedCount = trafficZones.filter((z) => z.status === 'congested').length;
  const avgCongestion =
    trafficZones.length > 0
      ? Math.round(trafficZones.reduce((acc, z) => acc + z.congestionPercent, 0) / trafficZones.length)
      : null;

  const trafficHeadline =
    gridlockCount > 0
      ? `${gridlockCount} Gridlock`
      : congestedCount > 0
      ? `${congestedCount} Busy`
      : trafficZones.length > 0
      ? 'Clear Flow'
      : 'Active';

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 my-4">
      {/* Weather Card */}
      <div className="dashboard-card p-3 flex flex-col justify-between">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span className="flex items-center gap-1.5 font-semibold uppercase tracking-wider text-[10px]">
            <CloudRain className="w-3.5 h-3.5 text-blue-400" /> Weather
          </span>
          <span
            className={`text-[10px] uppercase font-mono px-1 py-0.2 rounded ${
              weather.status === 'live'
                ? 'text-emerald-400 bg-emerald-950/60'
                : weather.status === 'stale'
                ? 'text-amber-400 bg-amber-950/60'
                : 'text-slate-400 bg-slate-800'
            }`}
          >
            {weather.status}
          </span>
        </div>
        <div className="mt-2">
          {weather.status !== 'unavailable' && weather.temperatureC !== null ? (
            <div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-xl font-bold text-white font-mono">
                  {weather.temperatureC}°C
                </span>
                <span className="text-xs text-slate-300">
                  {weather.rainMm && weather.rainMm > 0 ? `${weather.rainMm} mm` : 'Dry'}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {weather.precipitationProbability !== null
                  ? `${weather.precipitationProbability}% rain chance`
                  : 'Open-Meteo'}
              </p>
            </div>
          ) : (
            <div className="text-xs text-slate-400 flex items-center gap-1 py-1">
              <Info className="w-3.5 h-3.5 text-slate-500" />
              <span>Unavailable</span>
            </div>
          )}
        </div>
      </div>

      {/* Traffic Card */}
      <div className="dashboard-card p-3 flex flex-col justify-between">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span className="flex items-center gap-1.5 font-semibold uppercase tracking-wider text-[10px]">
            <Car className="w-3.5 h-3.5 text-amber-400" /> Traffic
          </span>
          <span
            className={`text-[10px] uppercase font-mono px-1 py-0.2 rounded ${
              traffic.status === 'live'
                ? 'text-emerald-400 bg-emerald-950/60'
                : traffic.status === 'stale'
                ? 'text-amber-400 bg-amber-950/60'
                : 'text-slate-400 bg-slate-800'
            }`}
          >
            {traffic.status}
          </span>
        </div>
        <div className="mt-2">
          {traffic.status !== 'unavailable' ? (
            <div>
              <div className="flex items-baseline gap-1.5">
                <span
                  className={`text-lg font-bold font-mono ${
                    gridlockCount > 0
                      ? 'text-red-400'
                      : congestedCount > 0
                      ? 'text-amber-300'
                      : 'text-white'
                  }`}
                >
                  {trafficHeadline}
                </span>
                {avgCongestion !== null && (
                  <span className="text-xs text-slate-400 font-mono">{avgCongestion}%</span>
                )}
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                {traffic.source}
              </p>
            </div>
          ) : (
            <div className="text-xs text-slate-400 flex items-center gap-1 py-1">
              <Info className="w-3.5 h-3.5 text-slate-500" />
              <span>Unavailable</span>
            </div>
          )}
        </div>
      </div>

      {/* Airport Pressure Card (Interactive) */}
      <button
        type="button"
        onClick={() => onOpenArrivals('airport')}
        className="dashboard-card p-3 flex flex-col justify-between text-left hover:border-indigo-500/60 transition group cursor-pointer"
      >
        <div className="flex items-center justify-between text-xs text-slate-400 w-full">
          <span className="flex items-center gap-1.5 font-semibold uppercase tracking-wider text-[10px]">
            <Plane className="w-3.5 h-3.5 text-indigo-400" /> Airport (MIA)
          </span>
          <span
            className={`text-[10px] uppercase font-mono px-1 py-0.2 rounded ${
              airport.status === 'live'
                ? 'text-emerald-400 bg-emerald-950/60'
                : airport.status === 'scheduled'
                ? 'text-blue-400 bg-blue-950/60'
                : airport.status === 'stale'
                ? 'text-amber-400 bg-amber-950/60'
                : 'text-slate-400 bg-slate-800'
            }`}
          >
            {airport.status}
          </span>
        </div>
        <div className="mt-2 w-full">
          {airport.status !== 'unavailable' ? (
            <div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-xl font-bold text-white font-mono">
                  {airport.arrivalsNext60Min}
                </span>
                <span className="text-xs text-slate-300">in 60m</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5 flex items-center justify-between">
                <span>{airport.recentLandedPassengersExitingNow} exiting now</span>
                <ChevronRight className="w-3.5 h-3.5 text-indigo-400 group-hover:translate-x-0.5 transition" />
              </p>
            </div>
          ) : (
            <div className="text-xs text-slate-400 flex items-center justify-between py-1">
              <span className="flex items-center gap-1">
                <Info className="w-3.5 h-3.5 text-slate-500" />
                Unavailable
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-indigo-400 transition" />
            </div>
          )}
        </div>
      </button>

      {/* Cruise Liners Card (Interactive) */}
      <button
        type="button"
        onClick={() => onOpenArrivals('cruise')}
        className="dashboard-card p-3 flex flex-col justify-between text-left hover:border-cyan-500/60 transition group cursor-pointer"
      >
        <div className="flex items-center justify-between text-xs text-slate-400 w-full">
          <span className="flex items-center gap-1.5 font-semibold uppercase tracking-wider text-[10px]">
            <Ship className="w-3.5 h-3.5 text-cyan-400" /> Cruise Liners
          </span>
          <span
            className={`text-[10px] uppercase font-mono px-1 py-0.2 rounded ${
              cruise.status === 'live'
                ? 'text-emerald-400 bg-emerald-950/60'
                : cruise.status === 'scheduled'
                ? 'text-cyan-400 bg-cyan-950/60'
                : cruise.status === 'stale'
                ? 'text-amber-400 bg-amber-950/60'
                : 'text-slate-400 bg-slate-800'
            }`}
          >
            {cruise.status}
          </span>
        </div>
        <div className="mt-2 w-full">
          {cruise.status !== 'unavailable' ? (
            <div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-xl font-bold text-white font-mono">
                  {cruise.shipsInPortNow}
                </span>
                <span className="text-xs text-slate-300">in port</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5 flex items-center justify-between">
                <span>
                  {cruise.disembarkingNow > 0
                    ? `${cruise.disembarkingNow} disembarking`
                    : `${cruise.arrivingNext4Hours} arriving (4h)`}
                </span>
                <ChevronRight className="w-3.5 h-3.5 text-cyan-400 group-hover:translate-x-0.5 transition" />
              </p>
            </div>
          ) : (
            <div className="text-xs text-slate-400 flex items-center justify-between py-1">
              <span className="flex items-center gap-1">
                <Info className="w-3.5 h-3.5 text-slate-500" />
                Unavailable
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-cyan-400 transition" />
            </div>
          )}
        </div>
      </button>

      {/* Events Card */}
      <div className="dashboard-card p-3 flex flex-col justify-between col-span-2 sm:col-span-1">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span className="flex items-center gap-1.5 font-semibold uppercase tracking-wider text-[10px]">
            <Calendar className="w-3.5 h-3.5 text-pink-400" /> Malta Events
          </span>
          <span
            className={`text-[10px] uppercase font-mono px-1 py-0.2 rounded ${
              events.status === 'live'
                ? 'text-emerald-400 bg-emerald-950/60'
                : events.status === 'stale'
                ? 'text-amber-400 bg-amber-950/60'
                : 'text-slate-400 bg-slate-800'
            }`}
          >
            {events.status}
          </span>
        </div>
        <div className="mt-2">
          {events.status !== 'unavailable' && events.events.length > 0 ? (
            <div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-xl font-bold text-white font-mono">
                  {events.events.length}
                </span>
                <span className="text-xs text-slate-300">Upcoming</span>
              </div>
              <p className="text-[11px] text-slate-400 truncate mt-0.5" title={events.events[0]?.title}>
                {events.events[0]?.title}
              </p>
            </div>
          ) : (
            <div className="text-xs text-slate-400 flex items-center gap-1 py-1">
              <Info className="w-3.5 h-3.5 text-slate-500" />
              <span>{events.status === 'unavailable' ? 'Unavailable' : 'No major events'}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

'use client';

import React from 'react';
import {
  CloudRain,
  Car,
  Plane,
  Calendar,
  AlertTriangle,
  Info,
} from 'lucide-react';
import { WeatherData, TrafficData, AirportData, EventsData } from '@/types/domain';

interface LiveConditionsBarProps {
  weather: WeatherData;
  traffic: TrafficData;
  airport: AirportData;
  events: EventsData;
}

export const LiveConditionsBar: React.FC<LiveConditionsBarProps> = ({
  weather,
  traffic,
  airport,
  events,
}) => {
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 my-4">
      {/* Weather Card */}
      <div className="dashboard-card p-3 flex flex-col justify-between">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span className="flex items-center gap-1.5 font-semibold uppercase tracking-wider text-[10px]">
            <CloudRain className="w-3.5 h-3.5 text-blue-400" /> Weather
          </span>
          <span className={`text-[10px] uppercase font-mono px-1 py-0.2 rounded ${
            weather.status === 'live'
              ? 'text-emerald-400 bg-emerald-950/60'
              : weather.status === 'stale'
              ? 'text-amber-400 bg-amber-950/60'
              : 'text-slate-400 bg-slate-800'
          }`}>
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
                  {weather.rainMm && weather.rainMm > 0 ? `${weather.rainMm} mm rain` : 'Dry'}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {weather.precipitationProbability ? `${weather.precipitationProbability}% rain chance` : 'Open-Meteo'}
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
          <span className={`text-[10px] uppercase font-mono px-1 py-0.2 rounded ${
            traffic.status === 'live'
              ? 'text-emerald-400 bg-emerald-950/60'
              : traffic.status === 'stale'
              ? 'text-amber-400 bg-amber-950/60'
              : 'text-slate-400 bg-slate-800'
          }`}>
            {traffic.status}
          </span>
        </div>
        <div className="mt-2">
          {traffic.status !== 'unavailable' ? (
            <div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-xl font-bold text-white font-mono">
                  Active
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                TrafficMalta Public Feed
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

      {/* Airport Pressure Card */}
      <div className="dashboard-card p-3 flex flex-col justify-between">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span className="flex items-center gap-1.5 font-semibold uppercase tracking-wider text-[10px]">
            <Plane className="w-3.5 h-3.5 text-indigo-400" /> Airport (MIA)
          </span>
          <span className={`text-[10px] uppercase font-mono px-1 py-0.2 rounded ${
            airport.status === 'live'
              ? 'text-emerald-400 bg-emerald-950/60'
              : airport.status === 'scheduled'
              ? 'text-blue-400 bg-blue-950/60'
              : 'text-slate-400 bg-slate-800'
          }`}>
            {airport.status}
          </span>
        </div>
        <div className="mt-2">
          {airport.status !== 'unavailable' ? (
            <div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-xl font-bold text-white font-mono">
                  {airport.arrivalsNext60Min}
                </span>
                <span className="text-xs text-slate-300">in next 60m</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {airport.recentLandedPassengersExitingNow} flight(s) exiting now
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

      {/* Events Card */}
      <div className="dashboard-card p-3 flex flex-col justify-between">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span className="flex items-center gap-1.5 font-semibold uppercase tracking-wider text-[10px]">
            <Calendar className="w-3.5 h-3.5 text-pink-400" /> Malta Events
          </span>
          <span className={`text-[10px] uppercase font-mono px-1 py-0.2 rounded ${
            events.status === 'live'
              ? 'text-emerald-400 bg-emerald-950/60'
              : events.status === 'stale'
              ? 'text-amber-400 bg-amber-950/60'
              : 'text-slate-400 bg-slate-800'
          }`}>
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

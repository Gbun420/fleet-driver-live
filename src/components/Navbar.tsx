'use client';

import React from 'react';
import {
  Activity,
  Navigation,
  Settings as SettingsIcon,
  ShieldAlert,
  Clock,
  RefreshCw,
} from 'lucide-react';
import { FatigueStatus } from '@/lib/engine/finance';

interface NavbarProps {
  isShiftActive: boolean;
  activeDurationMinutes: number;
  fatigueStatus: FatigueStatus;
  gpsActive: boolean;
  isRefreshing: boolean;
  onRefresh: () => void;
  onOpenSourceHealth: () => void;
  onOpenSettings: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  isShiftActive,
  activeDurationMinutes,
  fatigueStatus,
  gpsActive,
  isRefreshing,
  onRefresh,
  onOpenSourceHealth,
  onOpenSettings,
}) => {
  const formatDuration = (mins: number) => {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${h}h ${m < 10 ? '0' : ''}${m}m`;
  };

  return (
    <header className="sticky top-0 z-40 bg-[#0c1424]/95 backdrop-blur border-b border-slate-800 px-4 py-3">
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-2">
        {/* Brand & Malta Flag Accent */}
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded bg-gradient-to-br from-blue-700 to-indigo-900 border border-blue-500/30 flex items-center justify-center font-bold text-white text-xs tracking-wider shadow-sm">
            FDL
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <h1 className="text-sm md:text-base font-bold tracking-tight text-white">
                Fleet Driver Live
              </h1>
              <span className="text-[10px] px-1.5 py-0.5 rounded font-mono font-medium bg-slate-800 text-slate-300 border border-slate-700">
                MALTA
              </span>
            </div>
            <p className="text-[11px] text-slate-400 hidden sm:block">
              Y-Plate Real-Time Positioning Decision Support
            </p>
          </div>
        </div>

        {/* Operational Status Badges */}
        <div className="flex items-center gap-2">
          {/* Fatigue / Work Duration Warning Indicator */}
          {fatigueStatus.isApproachingLimit && (
            <div
              className={`flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold ${
                fatigueStatus.level === 'critical'
                  ? 'bg-red-950/80 text-red-300 border border-red-700 animate-pulse'
                  : fatigueStatus.level === 'strong_warning'
                  ? 'bg-amber-950/80 text-amber-300 border border-amber-700'
                  : 'bg-yellow-950/70 text-yellow-300 border border-yellow-800'
              }`}
              title={fatigueStatus.warningMessage}
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span className="hidden md:inline">{(fatigueStatus.minutesWorkedLast24Hours / 60).toFixed(1)}h / 24h</span>
            </div>
          )}

          {/* Active Shift Ticker */}
          {isShiftActive ? (
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-emerald-950/60 border border-emerald-800/80 text-emerald-300 text-xs font-mono">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
              <Clock className="w-3.5 h-3.5 ml-0.5" />
              <span>{formatDuration(activeDurationMinutes)}</span>
            </div>
          ) : (
            <div className="hidden sm:flex items-center gap-1 px-2 py-1 rounded bg-slate-800/60 border border-slate-700 text-slate-400 text-xs font-mono">
              <span>Offline</span>
            </div>
          )}

          {/* GPS Status Indicator */}
          <div
            className={`flex items-center gap-1 px-2 py-1 rounded text-xs font-medium border ${
              gpsActive
                ? 'bg-blue-950/60 border-blue-800/70 text-blue-300'
                : 'bg-slate-800/80 border-slate-700 text-amber-400'
            }`}
            title={gpsActive ? 'GPS Signal Connected' : 'Using Manual Zone Selection'}
          >
            <Navigation className="w-3 h-3" />
            <span className="hidden sm:inline">{gpsActive ? 'GPS Active' : 'Manual Zone'}</span>
          </div>

          {/* Refresh Button */}
          <button
            onClick={onRefresh}
            disabled={isRefreshing}
            className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 hover:text-white transition disabled:opacity-50"
            title="Refresh Live Data"
          >
            <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-blue-400' : ''}`} />
          </button>

          {/* Source Health Modal Trigger */}
          <button
            onClick={onOpenSourceHealth}
            className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 hover:text-white transition"
            title="Sources Diagnostic"
          >
            <Activity className="w-4 h-4 text-emerald-400" />
          </button>

          {/* Settings Modal Trigger */}
          <button
            onClick={onOpenSettings}
            className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 hover:text-white transition"
            title="Settings & Financial Configuration"
          >
            <SettingsIcon className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
};

'use client';

import React from 'react';
import {
  Activity,
  Navigation,
  Settings as SettingsIcon,
  ShieldAlert,
  Clock,
  RefreshCw,
  Crown,
  Compass,
  LogOut,
} from 'lucide-react';
import Link from 'next/link';
import { FatigueStatus } from '@/lib/engine/finance';

export interface SessionInfo {
  role: 'owner' | 'driver';
  email?: string;
  expiresAt?: string;
}

interface NavbarProps {
  isShiftActive: boolean;
  activeDurationMinutes: number;
  fatigueStatus: FatigueStatus;
  gpsActive: boolean;
  isRefreshing: boolean;
  session: SessionInfo | null;
  onRefresh: () => void;
  onOpenSourceHealth: () => void;
  onOpenSettings: () => void;
  onOpenAdminInvites: () => void;
  onLogout: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  isShiftActive,
  activeDurationMinutes,
  fatigueStatus,
  gpsActive,
  isRefreshing,
  session,
  onRefresh,
  onOpenSourceHealth,
  onOpenSettings,
  onOpenAdminInvites,
  onLogout,
}) => {
  const formatDuration = (mins: number) => {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${h}h ${m < 10 ? '0' : ''}${m}m`;
  };

  return (
    <header className="sticky top-0 z-40 bg-[#0c1424]/95 backdrop-blur border-b border-slate-800 px-3 sm:px-4 py-3">
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-2">
        {/* Brand & Malta Flag Accent */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded bg-gradient-to-br from-blue-700 to-indigo-900 border border-blue-500/30 flex items-center justify-center font-bold text-white text-xs tracking-wider shadow-sm shrink-0">
            FDL
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h1 className="text-sm md:text-base font-bold tracking-tight text-white truncate">
                Ferrugia Bundy Drivers
              </h1>
              <span className="text-[10px] px-1.5 py-0.5 rounded font-mono font-medium bg-slate-800 text-slate-300 border border-slate-700 hidden xs:inline-block">
                MALTA
              </span>
            </div>
            <p className="text-[11px] text-slate-400 hidden sm:block">
              Y-Plate Real-Time Positioning Decision Support
            </p>
          </div>
        </div>

        {/* Operational Status Badges & Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Owner / Admin Master Badge + Invites Button */}
          {session?.role === 'owner' && (
            <button
              type="button"
              onClick={onOpenAdminInvites}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-amber-950/70 hover:bg-amber-900/70 border border-amber-700/70 text-amber-300 text-xs font-semibold transition"
              title="Admin Master — Manage Driver Invites"
            >
              <Crown className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden sm:inline">Admin Master</span>
            </button>
          )}
          {session?.role === 'owner' && (
            <Link
              href="/fleet"
              title="Ferrugia Fleet Radar — fleet oversight"
            >
              <button
                type="button"
                className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-blue-950/70 hover:bg-blue-900/70 border border-blue-700/70 text-blue-300 text-xs font-semibold transition"
              >
                <Compass className="w-3.5 h-3.5 text-blue-400" />
                <span className="hidden sm:inline">Fleet Radar</span>
              </button>
            </Link>
          )}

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
            <div className="flex items-center gap-1.5 px-2 py-1 rounded bg-emerald-950/60 border border-emerald-800/80 text-emerald-300 text-xs font-mono">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
              <Clock className="w-3.5 h-3.5 ml-0.5 hidden sm:inline" />
              <span>{formatDuration(activeDurationMinutes)}</span>
            </div>
          ) : (
            <div className="hidden md:flex items-center gap-1 px-2 py-1 rounded bg-slate-800/60 border border-slate-700 text-slate-400 text-xs font-mono">
              <span>Offline</span>
            </div>
          )}

          {/* GPS Status Indicator */}
          <div
            className={`hidden sm:flex items-center gap-1 px-2 py-1 rounded text-xs font-medium border ${
              gpsActive
                ? 'bg-blue-950/60 border-blue-800/70 text-blue-300'
                : 'bg-slate-800/80 border-slate-700 text-amber-400'
            }`}
            title={gpsActive ? 'GPS Signal Connected' : 'Using Manual Zone Selection'}
          >
            <Navigation className="w-3 h-3" />
            <span className="hidden lg:inline">{gpsActive ? 'GPS Active' : 'Manual Zone'}</span>
          </div>

          {/* Refresh Button */}
          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 hover:text-white transition disabled:opacity-50"
            title="Refresh Live Data"
          >
            <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-blue-400' : ''}`} />
          </button>

          {/* Source Health Modal Trigger */}
          <button
            type="button"
            onClick={onOpenSourceHealth}
            className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 hover:text-white transition"
            title="Sources Diagnostic"
          >
            <Activity className="w-4 h-4 text-emerald-400" />
          </button>

          {/* Settings Modal Trigger */}
          <button
            type="button"
            onClick={onOpenSettings}
            className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 hover:text-white transition"
            title="Settings & Financial Configuration"
          >
            <SettingsIcon className="w-4 h-4" />
          </button>

          {/* Logout Button */}
          <button
            type="button"
            onClick={onLogout}
            className="p-1.5 rounded bg-slate-800 hover:bg-red-950/70 border border-slate-700 hover:border-red-800/70 text-slate-300 hover:text-red-300 transition"
            title={session?.email ? `Sign out (${session.email})` : 'Sign out'}
            aria-label="Sign out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
};

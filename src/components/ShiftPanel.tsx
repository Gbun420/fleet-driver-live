'use client';

import React, { useState } from 'react';
import {
  Play,
  Square,
  Plus,
  Clock,
  Euro,
  TrendingUp,
  ShieldAlert,
  AlertTriangle,
} from 'lucide-react';
import { Shift, ZoneId, DriverSettings } from '@/types/domain';
import { FatigueStatus, calculateFinancialBreakdown } from '@/lib/engine/finance';
import { ALL_ZONE_IDS, MALTA_ZONES } from '@/config/zones';

interface ShiftPanelProps {
  activeShift: Shift | null;
  activeDurationMinutes: number;
  fatigueStatus: FatigueStatus;
  settings: DriverSettings;
  defaultZoneId: ZoneId;
  onStartShift: (zoneId: ZoneId) => Promise<void>;
  onAddFare: (passengerFare: number, tip?: number) => Promise<void>;
  onEndShift: () => Promise<Shift | null>;
}

export const ShiftPanel: React.FC<ShiftPanelProps> = ({
  activeShift,
  activeDurationMinutes,
  fatigueStatus,
  settings,
  defaultZoneId,
  onStartShift,
  onAddFare,
  onEndShift,
}) => {
  const [selectedStartZone, setSelectedStartZone] = useState<ZoneId>(defaultZoneId);
  const [quickFareInput, setQuickFareInput] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const hours = activeDurationMinutes > 0 ? activeDurationMinutes / 60 : 0;
  const fares = activeShift?.passengerFares ?? 0;
  const trips = activeShift?.tripsCount ?? 0;
  const fareRatePerHour = hours > 0 ? fares / hours : 0;

  const financial = calculateFinancialBreakdown(fares, settings);

  const handleQuickAdd = async (amount: number) => {
    if (!activeShift || isSubmitting) return;
    setIsSubmitting(true);
    try {
      await onAddFare(amount, 0);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCustomFareSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = parseFloat(quickFareInput);
    if (isNaN(val) || val <= 0 || !activeShift || isSubmitting) return;
    setIsSubmitting(true);
    try {
      await onAddFare(val, 0);
      setQuickFareInput('');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="dashboard-card p-4 md:p-5 my-4">
      {/* Header with 12h Rolling Warning */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-bold tracking-tight text-white uppercase tracking-wider flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-blue-400" /> Shift Operations
          </h3>
          <span className={`text-[10px] px-2 py-0.5 rounded font-bold uppercase ${
            activeShift
              ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
              : 'bg-slate-800 text-slate-400 border border-slate-700'
          }`}>
            {activeShift ? 'Online' : 'Offline'}
          </span>
        </div>

        {/* 24-Hour Rolling Fatigue Notice */}
        <div className="flex items-center gap-1.5 text-xs">
          <span className="text-slate-400">24h Work Duration:</span>
          <span className={`font-mono font-bold px-2 py-0.5 rounded ${
            fatigueStatus.level === 'critical'
              ? 'bg-red-950 text-red-300 border border-red-700'
              : fatigueStatus.level === 'strong_warning'
              ? 'bg-amber-950 text-amber-300 border border-amber-700'
              : fatigueStatus.level === 'caution'
              ? 'bg-yellow-950 text-yellow-300 border border-yellow-800'
              : 'bg-slate-800 text-slate-300'
          }`}>
            {(fatigueStatus.minutesWorkedLast24Hours / 60).toFixed(1)} hrs
          </span>
        </div>
      </div>

      {/* Operational Warning Alert Banner */}
      {fatigueStatus.isApproachingLimit && (
        <div className={`my-3 p-3 rounded-lg border text-xs flex items-start gap-2.5 ${
          fatigueStatus.level === 'critical'
            ? 'bg-red-950/80 border-red-800 text-red-200'
            : 'bg-amber-950/80 border-amber-800 text-amber-200'
        }`}>
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
          <div>
            <p className="font-bold">{fatigueStatus.warningMessage}</p>
            <p className="text-[11px] opacity-80 mt-0.5">
              Operational aid — fleet/operator records remain authoritative.
            </p>
          </div>
        </div>
      )}

      {/* Active Shift Controls & Metrics */}
      {activeShift ? (
        <div className="mt-4 space-y-4">
          {/* Live Metrics Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="bg-slate-900/60 p-2.5 rounded-lg border border-slate-800/80">
              <span className="text-[10px] text-slate-400 uppercase font-semibold">Online Duration</span>
              <p className="text-lg font-mono font-bold text-white mt-0.5">
                {Math.floor(activeDurationMinutes / 60)}h {activeDurationMinutes % 60}m
              </p>
            </div>

            <div className="bg-slate-900/60 p-2.5 rounded-lg border border-slate-800/80">
              <span className="text-[10px] text-slate-400 uppercase font-semibold">Passenger Fares</span>
              <p className="text-lg font-mono font-bold text-emerald-400 mt-0.5">
                €{fares.toFixed(2)}
              </p>
              <span className="text-[10px] text-slate-400">{trips} trip(s)</span>
            </div>

            <div className="bg-slate-900/60 p-2.5 rounded-lg border border-slate-800/80">
              <span className="text-[10px] text-slate-400 uppercase font-semibold">Est. Driver Payout</span>
              <p className="text-lg font-mono font-bold text-blue-400 mt-0.5">
                €{financial.driverPayout.toFixed(2)}
              </p>
              <span className="text-[10px] text-slate-400">({(settings.fleetSplitRate * (1 - settings.boltCommissionRate) * 100).toFixed(0)}% net share)</span>
            </div>

            <div className="bg-slate-900/60 p-2.5 rounded-lg border border-slate-800/80">
              <span className="text-[10px] text-slate-400 uppercase font-semibold">Current Pace</span>
              <p className="text-lg font-mono font-bold text-white mt-0.5 flex items-center gap-1">
                <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
                €{fareRatePerHour.toFixed(1)}/h
              </p>
              <span className="text-[10px] text-slate-400">
                €{(fareRatePerHour * (1 - settings.boltCommissionRate) * settings.fleetSplitRate).toFixed(1)}/h net
              </span>
            </div>
          </div>

          {/* Quick Fare Logger */}
          <div className="p-3 rounded-lg bg-slate-900/40 border border-slate-800">
            <span className="text-xs font-semibold text-slate-300 block mb-2">
              Log Completed Passenger Trip Fare (€)
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {[8, 12, 16, 22, 30].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => handleQuickAdd(preset)}
                  disabled={isSubmitting}
                  className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 active:bg-blue-900 text-white font-mono font-bold text-xs border border-slate-700 transition"
                >
                  +€{preset}
                </button>
              ))}

              {/* Custom Amount */}
              <form onSubmit={handleCustomFareSubmit} className="flex items-center gap-1.5 ml-auto">
                <input
                  type="number"
                  step="0.10"
                  min="1"
                  placeholder="Custom €"
                  value={quickFareInput}
                  onChange={(e) => setQuickFareInput(e.target.value)}
                  className="w-24 px-2 py-1.5 rounded bg-slate-950 border border-slate-700 text-white text-xs font-mono focus:outline-none focus:border-blue-500"
                />
                <button
                  type="submit"
                  disabled={isSubmitting || !quickFareInput}
                  className="p-1.5 rounded bg-blue-600 hover:bg-blue-500 text-white disabled:opacity-50 transition"
                  title="Add fare"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </form>
            </div>
          </div>

          {/* End Shift Button */}
          <button
            onClick={onEndShift}
            className="w-full py-2.5 rounded-lg bg-red-950/70 hover:bg-red-900 text-red-300 hover:text-white border border-red-800/80 font-semibold text-xs transition flex items-center justify-center gap-1.5"
          >
            <Square className="w-3.5 h-3.5" /> End Active Shift
          </button>
        </div>
      ) : (
        /* Shift Not Active - Start Shift Form */
        <div className="mt-4 flex flex-col sm:flex-row items-center justify-between gap-3 p-3 bg-slate-900/40 rounded-lg border border-slate-800">
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <span className="text-xs text-slate-300 font-medium whitespace-nowrap">Starting Zone:</span>
            <select
              value={selectedStartZone}
              onChange={(e) => setSelectedStartZone(e.target.value as ZoneId)}
              className="bg-slate-950 border border-slate-700 text-white text-xs rounded px-2.5 py-1.5 focus:outline-none focus:border-blue-500"
            >
              {ALL_ZONE_IDS.map((zid) => (
                <option key={zid} value={zid}>
                  {MALTA_ZONES[zid].name}
                </option>
              ))}
            </select>
          </div>

          <button
            onClick={() => onStartShift(selectedStartZone)}
            className="w-full sm:w-auto px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs transition shadow-md flex items-center justify-center gap-1.5"
          >
            <Play className="w-3.5 h-3.5 fill-current" /> Start Shift Now
          </button>
        </div>
      )}
    </div>
  );
};

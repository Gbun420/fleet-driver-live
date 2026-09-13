'use client';

import React from 'react';
import { Euro, Target, TrendingUp, CheckCircle, Clock } from 'lucide-react';
import { WeeklyProgress } from '@/lib/engine/finance';

interface WeeklyFinancialCardProps {
  progress: WeeklyProgress;
  taxReservePercentage: number;
}

export const WeeklyFinancialCard: React.FC<WeeklyFinancialCardProps> = ({
  progress,
  taxReservePercentage,
}) => {
  return (
    <div className="dashboard-card p-4 md:p-5 my-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
        <div>
          <h3 className="text-sm font-bold tracking-tight text-white uppercase tracking-wider flex items-center gap-1.5">
            <Target className="w-4 h-4 text-emerald-400" /> Weekly Financial Target
          </h3>
          <p className="text-[11px] text-slate-400">
            Operating Pace &amp; Driver Fleet Payout (Europe/Malta)
          </p>
        </div>

        {progress.targetAchieved ? (
          <span className="px-2.5 py-1 rounded bg-emerald-950 text-emerald-300 border border-emerald-800 text-xs font-bold flex items-center gap-1">
            <CheckCircle className="w-3.5 h-3.5" /> Target Achieved
          </span>
        ) : (
          <span className="text-xs font-mono text-slate-300">
            €{progress.remainingFares.toFixed(2)} remaining
          </span>
        )}
      </div>

      {/* Progress Bar */}
      <div className="mt-4">
        <div className="flex justify-between text-xs mb-1 font-mono">
          <span className="text-slate-300 font-semibold">
            €{progress.passengerFaresWeek.toFixed(2)}{' '}
            <span className="text-slate-500 font-normal">turnover</span>
          </span>
          <span className="text-slate-400 font-semibold">
            Target: €{progress.weeklyFareTarget.toFixed(2)} ({progress.percentageAchieved.toFixed(1)}%)
          </span>
        </div>
        <div className="w-full h-2.5 rounded-full bg-slate-900 overflow-hidden border border-slate-800">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              progress.targetAchieved ? 'bg-emerald-500' : 'bg-blue-500'
            }`}
            style={{ width: `${Math.min(100, progress.percentageAchieved)}%` }}
          />
        </div>
        {progress.targetAchieved && (
          <p className="text-[11px] text-emerald-400 mt-1">
            Weekly passenger-fare target achieved. Only continue for high-opportunity hours if desired.
          </p>
        )}
      </div>

      {/* Financial Metrics Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 pt-3 border-t border-slate-800/60">
        <div>
          <span className="text-[10px] text-slate-400 uppercase font-semibold block">Driver Payout (Week)</span>
          <p className="text-base sm:text-lg font-mono font-bold text-white mt-0.5">
            €{progress.driverPayoutWeek.toFixed(2)}
          </p>
          <span className="text-[10px] text-slate-400">Before personal tax/NI</span>
        </div>

        <div>
          <span className="text-[10px] text-slate-400 uppercase font-semibold block">Monthly Payout Pace</span>
          <p className="text-base sm:text-lg font-mono font-bold text-blue-400 mt-0.5">
            €{progress.monthlyPayoutPace.toFixed(2)}
          </p>
          <span className="text-[10px] text-slate-400">Paced at 4.33 weeks</span>
        </div>

        <div>
          <span className="text-[10px] text-slate-400 uppercase font-semibold block">Online Hours</span>
          <p className="text-base sm:text-lg font-mono font-bold text-slate-200 mt-0.5 flex items-center gap-1">
            <Clock className="w-3.5 h-3.5 text-slate-400" />
            {progress.onlineHoursWeek.toFixed(1)}h
          </p>
          <span className="text-[10px] text-slate-400">This week</span>
        </div>

        <div>
          <span className="text-[10px] text-slate-400 uppercase font-semibold block">Earnings Efficiency</span>
          <p className="text-base sm:text-lg font-mono font-bold text-emerald-400 mt-0.5 flex items-center gap-1">
            <TrendingUp className="w-3.5 h-3.5" />
            €{progress.payoutPerHour.toFixed(1)}/h
          </p>
          <span className="text-[10px] text-slate-400">Driver payout per hour</span>
        </div>
      </div>

      {taxReservePercentage > 0 && (
        <div className="mt-3 pt-2 border-t border-slate-800/40 text-[11px] text-slate-400 flex items-center justify-between">
          <span>Configured Tax/NI Reserve ({taxReservePercentage}%):</span>
          <span className="font-mono text-slate-300">
            €{((progress.driverPayoutWeek * taxReservePercentage) / 100).toFixed(2)} reserved
          </span>
        </div>
      )}
    </div>
  );
};

'use client';

import React from 'react';
import {
  Navigation,
  RefreshCw,
  MapPin,
  Flame,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
} from 'lucide-react';
import { ZoneOpportunity, ZoneId, DriverSettings } from '@/types/domain';
import { MALTA_ZONES } from '@/config/zones';

interface BestZoneHeroProps {
  bestZone: ZoneOpportunity;
  isRefreshing: boolean;
  isHysteresisLocked?: boolean;
  switchReason?: string;
  settings: DriverSettings;
  onRefresh: () => void;
  onImHere: (zoneId: ZoneId) => void;
  onOpenBoltHeat: () => void;
}

export const BestZoneHero: React.FC<BestZoneHeroProps> = ({
  bestZone,
  isRefreshing,
  isHysteresisLocked,
  switchReason,
  settings,
  onRefresh,
  onImHere,
  onOpenBoltHeat,
}) => {
  const zoneDef = MALTA_ZONES[bestZone.zoneId];

  // Build external navigation link
  const openNavigation = () => {
    const lat = zoneDef.center.lat;
    const lng = zoneDef.center.lng;

    if (settings.preferredNavigation === 'waze') {
      window.open(`https://waze.com/ul?ll=${lat},${lng}&navigate=yes`, '_blank');
    } else if (settings.preferredNavigation === 'apple') {
      window.open(`maps://?daddr=${lat},${lng}`, '_blank');
    } else {
      window.open(`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`, '_blank');
    }
  };

  const getScoreColor = (score: number) => {
    if (score >= 75) return 'text-emerald-400 border-emerald-500/40 bg-emerald-950/40';
    if (score >= 50) return 'text-amber-400 border-amber-500/40 bg-amber-950/40';
    return 'text-slate-300 border-slate-700 bg-slate-800/40';
  };

  const getConfidenceBadge = (confidence: 'low' | 'medium' | 'high') => {
    switch (confidence) {
      case 'high':
        return (
          <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-900/60 text-emerald-300 border border-emerald-700/60 flex items-center gap-1">
            <CheckCircle2 className="w-3 h-3" /> High Confidence
          </span>
        );
      case 'medium':
        return (
          <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-900/60 text-amber-300 border border-amber-700/60 flex items-center gap-1">
            <AlertCircle className="w-3 h-3" /> Medium Confidence
          </span>
        );
      case 'low':
      default:
        return (
          <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-800 text-slate-300 border border-slate-700 flex items-center gap-1">
            <AlertCircle className="w-3 h-3 text-slate-400" /> Low Confidence
          </span>
        );
    }
  };

  return (
    <section className="dashboard-card p-5 md:p-6 border-l-4 border-l-blue-500 relative overflow-hidden">
      {/* Top Banner Tag */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <span className="text-[11px] uppercase tracking-wider font-bold text-blue-400 bg-blue-950/80 px-2 py-0.5 rounded border border-blue-800/60">
            Best Zone Now
          </span>
          {getConfidenceBadge(bestZone.confidence)}
          {isHysteresisLocked && (
            <span className="text-[11px] px-2 py-0.5 rounded bg-indigo-950/70 text-indigo-300 border border-indigo-800/60" title="Recommendation locked for stability">
              Stable Hold
            </span>
          )}
        </div>

        <div className="text-xs text-slate-400 flex items-center gap-2">
          <span>Approx. <strong className="text-white">{bestZone.estimatedTravelMinutes} min</strong> away</span>
          <span>•</span>
          <span><strong className="text-white">{bestZone.distanceKm.toFixed(1)} km</strong></span>
        </div>
      </div>

      {/* Main Zone Heading & Score */}
      <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-4 pb-4 border-b border-slate-800/80">
        <div>
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white flex items-center gap-2">
            {bestZone.zoneName}
          </h2>
          <p className="text-xs text-slate-400 capitalize mt-0.5">
            {bestZone.category.replace('_', ' ')} Zone
          </p>
        </div>

        {/* Opportunity Score Gauge */}
        <div className="flex items-baseline gap-2">
          <div className={`px-3 py-1.5 rounded-lg border font-mono font-bold flex items-baseline gap-1 ${getScoreColor(bestZone.opportunityScore)}`}>
            <span className="text-2xl sm:text-3xl">{bestZone.opportunityScore}</span>
            <span className="text-xs opacity-75">/100</span>
          </div>
          <span className="text-[11px] text-slate-400 uppercase tracking-wider font-semibold">
            Opportunity
          </span>
        </div>
      </div>

      {/* Switch Notification Banner if switch recently happened */}
      {switchReason && (
        <div className="my-3 px-3 py-1.5 rounded bg-blue-950/50 border border-blue-800/50 text-blue-200 text-xs">
          <strong>Recommendation update:</strong> {switchReason}
        </div>
      )}

      {/* WHY THIS ZONE Section */}
      <div className="mt-4 mb-5">
        <h3 className="text-xs uppercase tracking-wider font-bold text-slate-400 mb-2.5">
          Why This Zone
        </h3>
        <ul className="space-y-1.5">
          {bestZone.reasons.map((reason, idx) => (
            <li key={idx} className="flex items-start gap-2 text-xs sm:text-sm text-slate-200">
              <span className={`font-mono text-xs px-1.5 py-0.5 rounded shrink-0 ${
                reason.contribution > 0
                  ? 'bg-emerald-950 text-emerald-300 border border-emerald-800/50'
                  : 'bg-red-950 text-red-300 border border-red-800/50'
              }`}>
                {reason.contribution > 0 ? `+${reason.contribution}` : reason.contribution}
              </span>
              <span className="leading-snug">{reason.text}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* Action Buttons */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2">
        <button
          onClick={openNavigation}
          className="flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-semibold shadow-md hover:shadow-blue-600/30 transition active:scale-[0.98]"
        >
          <Navigation className="w-4 h-4" />
          <span>Navigate</span>
          <ExternalLink className="w-3 h-3 opacity-70 ml-0.5" />
        </button>

        <button
          onClick={() => onImHere(bestZone.zoneId)}
          className="flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white border border-slate-700 text-xs sm:text-sm font-semibold transition active:scale-[0.98]"
        >
          <MapPin className="w-4 h-4 text-emerald-400" />
          <span>I&apos;m Here</span>
        </button>

        <button
          onClick={onOpenBoltHeat}
          className="flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 hover:text-amber-200 border border-amber-900/40 text-xs sm:text-sm font-semibold transition active:scale-[0.98]"
        >
          <Flame className="w-4 h-4 text-amber-400" />
          <span>Report Bolt Heat</span>
        </button>

        <button
          onClick={onRefresh}
          disabled={isRefreshing}
          className="flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 text-xs sm:text-sm font-semibold transition disabled:opacity-50 active:scale-[0.98]"
        >
          <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-blue-400' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>
    </section>
  );
};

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
  Compass,
} from 'lucide-react';
import { ZoneOpportunity, ZoneId, DriverSettings, PickupHotspot } from '@/types/domain';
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

function getGoogleMapsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
}

function getWazeUrl(lat: number, lng: number): string {
  return `https://waze.com/ul?ll=${lat},${lng}&navigate=yes`;
}

function getKindBadgeClass(kind?: PickupHotspot['kind']): string {
  switch (kind) {
    case 'airport':
      return 'bg-indigo-950 text-indigo-300 border-indigo-800/70';
    case 'cruise':
      return 'bg-cyan-950 text-cyan-300 border-cyan-800/70';
    case 'ferry':
      return 'bg-teal-950 text-teal-300 border-teal-800/70';
    case 'nightlife':
      return 'bg-fuchsia-950 text-fuchsia-300 border-fuchsia-800/70';
    case 'transit':
      return 'bg-amber-950 text-amber-300 border-amber-800/70';
    case 'commercial':
    default:
      return 'bg-slate-800 text-slate-300 border-slate-700';
  }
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
  const hotspots = zoneDef.hotspots ?? [];
  const navTarget = hotspots[0]
    ? { lat: hotspots[0].lat, lng: hotspots[0].lng }
    : zoneDef.center;

  const openNavigation = () => {
    if (settings.preferredNavigation === 'waze') {
      window.open(getWazeUrl(navTarget.lat, navTarget.lng), '_blank', 'noopener,noreferrer');
    } else if (settings.preferredNavigation === 'apple') {
      window.open(`maps://?daddr=${navTarget.lat},${navTarget.lng}`, '_blank', 'noopener,noreferrer');
    } else {
      window.open(getGoogleMapsUrl(navTarget.lat, navTarget.lng), '_blank', 'noopener,noreferrer');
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
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[11px] uppercase tracking-wider font-bold text-blue-400 bg-blue-950/80 px-2 py-0.5 rounded border border-blue-800/60">
            Best Zone Now
          </span>
          {getConfidenceBadge(bestZone.confidence)}
          {isHysteresisLocked && (
            <span
              className="text-[11px] px-2 py-0.5 rounded bg-indigo-950/70 text-indigo-300 border border-indigo-800/60"
              title="Recommendation locked for stability"
            >
              Stable Hold
            </span>
          )}
        </div>

        <div className="text-xs text-slate-400 flex items-center gap-2">
          <span>
            Approx. <strong className="text-white">{bestZone.estimatedTravelMinutes} min</strong> away
          </span>
          <span>•</span>
          <span>
            <strong className="text-white">{bestZone.distanceKm.toFixed(1)} km</strong>
          </span>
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
          <div
            className={`px-3 py-1.5 rounded-lg border font-mono font-bold flex items-baseline gap-1 ${getScoreColor(
              bestZone.opportunityScore
            )}`}
          >
            <span className="text-2xl sm:text-3xl">{bestZone.opportunityScore}</span>
            <span className="text-xs opacity-75">/100</span>
          </div>
          <span className="text-[11px] text-slate-400 uppercase tracking-wider font-semibold">
            Opportunity
          </span>
        </div>
      </div>

      {/* Switch Notification Banner */}
      {switchReason && (
        <div className="my-3 px-3 py-1.5 rounded bg-blue-950/50 border border-blue-800/50 text-blue-200 text-xs">
          <strong>Recommendation update:</strong> {switchReason}
        </div>
      )}

      {/* WHY THIS ZONE & PICKUP STAGING HOTSPOTS */}
      <div className={`grid gap-4 mt-4 mb-5 ${hotspots.length > 0 ? 'lg:grid-cols-2' : 'grid-cols-1'}`}>
        <div>
          <h3 className="text-xs uppercase tracking-wider font-bold text-slate-400 mb-2.5">
            Why This Zone
          </h3>
          <ul className="space-y-1.5">
            {bestZone.reasons.map((reason, idx) => (
              <li key={idx} className="flex items-start gap-2 text-xs sm:text-sm text-slate-200">
                <span
                  className={`font-mono text-xs px-1.5 py-0.5 rounded shrink-0 ${
                    reason.contribution > 0
                      ? 'bg-emerald-950 text-emerald-300 border border-emerald-800/50'
                      : 'bg-red-950 text-red-300 border border-red-800/50'
                  }`}
                >
                  {reason.contribution > 0 ? `+${reason.contribution}` : reason.contribution}
                </span>
                <span className="leading-snug">{reason.text}</span>
              </li>
            ))}
          </ul>
        </div>

        {hotspots.length > 0 && (
          <div>
            <h3 className="text-xs uppercase tracking-wider font-bold text-slate-400 mb-2.5 flex items-center gap-1.5">
              <Compass className="w-3.5 h-3.5 text-cyan-400" />
              Pickup Staging Hotspots
            </h3>
            <div className="space-y-2">
              {hotspots.map((hs) => (
                <div
                  key={hs.id}
                  className="p-2.5 rounded-lg bg-slate-900/60 border border-slate-800/80 flex items-center justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-semibold text-white truncate">{hs.name}</span>
                      {hs.kind && (
                        <span
                          className={`text-[9px] uppercase font-bold px-1.5 py-0.5 rounded border ${getKindBadgeClass(
                            hs.kind
                          )}`}
                        >
                          {hs.kind}
                        </span>
                      )}
                    </div>
                    {hs.notes && (
                      <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">{hs.notes}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <a
                      href={getGoogleMapsUrl(hs.lat, hs.lng)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2 py-1 rounded bg-slate-800 hover:bg-blue-700 text-slate-200 hover:text-white border border-slate-700 text-[10px] font-semibold transition"
                      title={`Google Maps to ${hs.name}`}
                    >
                      Maps
                    </a>
                    <a
                      href={getWazeUrl(hs.lat, hs.lng)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2 py-1 rounded bg-slate-800 hover:bg-cyan-700 text-slate-200 hover:text-white border border-slate-700 text-[10px] font-semibold transition"
                      title={`Waze to ${hs.name}`}
                    >
                      Waze
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Action Buttons */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2">
        <button
          type="button"
          onClick={openNavigation}
          className="flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-semibold shadow-md hover:shadow-blue-600/30 transition active:scale-[0.98]"
        >
          <Navigation className="w-4 h-4" />
          <span>Navigate</span>
          <ExternalLink className="w-3 h-3 opacity-70 ml-0.5" />
        </button>

        <button
          type="button"
          onClick={() => onImHere(bestZone.zoneId)}
          className="flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white border border-slate-700 text-xs sm:text-sm font-semibold transition active:scale-[0.98]"
        >
          <MapPin className="w-4 h-4 text-emerald-400" />
          <span>I&apos;m Here</span>
        </button>

        <button
          type="button"
          onClick={onOpenBoltHeat}
          className="flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 hover:text-amber-200 border border-amber-900/40 text-xs sm:text-sm font-semibold transition active:scale-[0.98]"
        >
          <Flame className="w-4 h-4 text-amber-400" />
          <span>Report Bolt Heat</span>
        </button>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isRefreshing}
          className="flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 text-xs sm:text-sm font-semibold transition disabled:opacity-50 active:scale-[0.98]"
        >
          <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-blue-400' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* One-Tap Direct Maps & Waze Strip */}
      <div className="mt-3 pt-2.5 border-t border-slate-800/60 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
        <span>
          One-tap zone dispatch ({hotspots[0] ? hotspots[0].name : bestZone.zoneName}):
        </span>
        <div className="flex items-center gap-2">
          <a
            href={getGoogleMapsUrl(navTarget.lat, navTarget.lng)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-900 hover:bg-blue-950/70 text-blue-300 border border-slate-700 hover:border-blue-700 transition font-medium"
          >
            Google Maps <ExternalLink className="w-3 h-3" />
          </a>
          <a
            href={getWazeUrl(navTarget.lat, navTarget.lng)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-900 hover:bg-cyan-950/70 text-cyan-300 border border-slate-700 hover:border-cyan-700 transition font-medium"
          >
            Waze <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>
    </section>
  );
};

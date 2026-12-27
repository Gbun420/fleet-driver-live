'use client';

import React from 'react';
import { AlertTriangle, CheckCircle2, AlertCircle, MapPin } from 'lucide-react';
import { ZoneOpportunity, ZoneId } from '@/types/domain';
import { MALTA_ZONES } from '@/config/zones';

interface RankedZoneListProps {
  zones: ZoneOpportunity[];
  selectedZoneId?: ZoneId;
  onSelectZone: (zoneId: ZoneId) => void;
}

export const RankedZoneList: React.FC<RankedZoneListProps> = ({
  zones,
  selectedZoneId,
  onSelectZone,
}) => {
  const getTrafficBadge = (status: ZoneOpportunity['trafficStatus']) => {
    switch (status) {
      case 'severe_gridlock':
        return (
          <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-red-950 text-red-300 border border-red-800/80 inline-flex items-center gap-1">
            <AlertTriangle className="w-3 h-3" /> Gridlock
          </span>
        );
      case 'congested':
        return (
          <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-950/80 text-amber-300 border border-amber-800/60">
            Congested
          </span>
        );
      case 'moderate':
        return (
          <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-blue-950/80 text-blue-300 border border-blue-800/60">
            Moderate Flow
          </span>
        );
      case 'free':
        return (
          <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-800 text-slate-300 border border-slate-700">
            Free Flow
          </span>
        );
      default:
        return (
          <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-800 text-slate-400">
            Traffic N/A
          </span>
        );
    }
  };

  const getScoreColor = (score: number) => {
    if (score >= 75) return 'text-emerald-400';
    if (score >= 50) return 'text-amber-400';
    return 'text-slate-400';
  };

  return (
    <div className="dashboard-card overflow-hidden my-4">
      <div className="px-4 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold tracking-tight text-white uppercase">
          Ranked Operating Zones ({zones.length})
        </h3>
        <span className="text-xs text-slate-400">
          Ranked by expected earnings per online hour
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="bg-slate-900/60 text-slate-400 border-b border-slate-800 uppercase font-semibold text-[10px] tracking-wider">
              <th className="py-2.5 px-3">#</th>
              <th className="py-2.5 px-3">Zone &amp; Staging</th>
              <th className="py-2.5 px-3 text-center">Score</th>
              <th className="py-2.5 px-3 hidden sm:table-cell">Confidence</th>
              <th className="py-2.5 px-3">Distance</th>
              <th className="py-2.5 px-3">Traffic</th>
              <th className="py-2.5 px-3 hidden md:table-cell">Operational Factor</th>
              <th className="py-2.5 px-3 text-right">Navigate / Inspect</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {zones.map((zone, index) => {
              const isSelected = selectedZoneId === zone.zoneId;
              const zoneDef = MALTA_ZONES[zone.zoneId];
              const primaryHotspot = zoneDef?.hotspots?.[0];
              const navTarget = primaryHotspot
                ? { lat: primaryHotspot.lat, lng: primaryHotspot.lng }
                : zoneDef?.center;

              return (
                <tr
                  key={zone.zoneId}
                  onClick={() => onSelectZone(zone.zoneId)}
                  className={`cursor-pointer transition hover:bg-slate-800/40 ${
                    isSelected ? 'bg-blue-950/30' : index === 0 ? 'bg-emerald-950/10' : ''
                  }`}
                >
                  <td className="py-2.5 px-3 font-mono font-medium text-slate-500">
                    {index + 1}
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold text-slate-100">{zone.zoneName}</span>
                      {index === 0 && (
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-blue-900 text-blue-200 uppercase">
                          Top Pick
                        </span>
                      )}
                    </div>
                    {primaryHotspot && (
                      <div className="text-[10px] text-cyan-300/90 flex items-center gap-1 mt-0.5">
                        <MapPin className="w-2.5 h-2.5 shrink-0" />
                        <span className="truncate max-w-[190px]">{primaryHotspot.name}</span>
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-center font-mono font-bold text-sm">
                    <span className={getScoreColor(zone.opportunityScore)}>
                      {zone.opportunityScore}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap hidden sm:table-cell">
                    <span
                      className={`inline-flex items-center gap-1 font-medium capitalize text-[11px] ${
                        zone.confidence === 'high'
                          ? 'text-emerald-400'
                          : zone.confidence === 'medium'
                          ? 'text-amber-400'
                          : 'text-slate-400'
                      }`}
                    >
                      {zone.confidence === 'high' ? (
                        <CheckCircle2 className="w-3 h-3" />
                      ) : (
                        <AlertCircle className="w-3 h-3" />
                      )}
                      {zone.confidence}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap font-mono text-slate-300">
                    {zone.distanceKm.toFixed(1)} km{' '}
                    <span className="text-slate-500">(~{zone.estimatedTravelMinutes}m)</span>
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    {getTrafficBadge(zone.trafficStatus)}
                  </td>
                  <td
                    className="py-2.5 px-3 text-slate-300 max-w-xs truncate hidden md:table-cell"
                    title={zone.primaryReason}
                  >
                    {zone.primaryReason}
                  </td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      {navTarget && (
                        <>
                          <a
                            href={`https://www.google.com/maps/dir/?api=1&destination=${navTarget.lat},${navTarget.lng}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="px-2 py-1 rounded bg-slate-800 hover:bg-blue-700 text-blue-300 hover:text-white border border-slate-700 text-[10px] font-semibold transition"
                            title={`Google Maps to ${zone.zoneName}`}
                          >
                            Maps
                          </a>
                          <a
                            href={`https://waze.com/ul?ll=${navTarget.lat},${navTarget.lng}&navigate=yes`}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="px-2 py-1 rounded bg-slate-800 hover:bg-cyan-700 text-cyan-300 hover:text-white border border-slate-700 text-[10px] font-semibold transition"
                            title={`Waze to ${zone.zoneName}`}
                          >
                            Waze
                          </a>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectZone(zone.zoneId);
                        }}
                        className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 text-[11px] font-medium transition"
                      >
                        Inspect
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

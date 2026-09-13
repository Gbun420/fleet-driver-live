'use client';

import React from 'react';
import { Navigation, AlertTriangle, CheckCircle2, AlertCircle } from 'lucide-react';
import { ZoneOpportunity, ZoneId } from '@/types/domain';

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
          <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-red-950 text-red-300 border border-red-800/80 flex items-center gap-1">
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
      <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
        <h3 className="text-sm font-bold tracking-tight text-white uppercase tracking-wider">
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
              <th className="py-2.5 px-3">Zone</th>
              <th className="py-2.5 px-3 text-center">Score</th>
              <th className="py-2.5 px-3">Confidence</th>
              <th className="py-2.5 px-3">Travel Distance / Time</th>
              <th className="py-2.5 px-3">Traffic State</th>
              <th className="py-2.5 px-3">Operational Factor</th>
              <th className="py-2.5 px-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {zones.map((zone, index) => {
              const isSelected = selectedZoneId === zone.zoneId;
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
                  <td className="py-2.5 px-3 font-semibold text-slate-100 whitespace-nowrap">
                    {zone.zoneName}
                    {index === 0 && (
                      <span className="ml-1.5 px-1.5 py-0.5 rounded text-[9px] font-bold bg-blue-900 text-blue-200 uppercase">
                        Top Pick
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-center font-mono font-bold text-sm">
                    <span className={getScoreColor(zone.opportunityScore)}>
                      {zone.opportunityScore}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <span className={`inline-flex items-center gap-1 font-medium capitalize text-[11px] ${
                      zone.confidence === 'high'
                        ? 'text-emerald-400'
                        : zone.confidence === 'medium'
                        ? 'text-amber-400'
                        : 'text-slate-400'
                    }`}>
                      {zone.confidence === 'high' ? (
                        <CheckCircle2 className="w-3 h-3" />
                      ) : (
                        <AlertCircle className="w-3 h-3" />
                      )}
                      {zone.confidence}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap font-mono text-slate-300">
                    {zone.distanceKm.toFixed(1)} km (~{zone.estimatedTravelMinutes}m)
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    {getTrafficBadge(zone.trafficStatus)}
                  </td>
                  <td className="py-2.5 px-3 text-slate-300 max-w-xs truncate" title={zone.primaryReason}>
                    {zone.primaryReason}
                  </td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectZone(zone.zoneId);
                      }}
                      className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 text-[11px] font-medium transition"
                    >
                      Inspect
                    </button>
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

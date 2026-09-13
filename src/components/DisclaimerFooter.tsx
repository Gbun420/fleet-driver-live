import React from 'react';
import { OSM_ATTRIBUTION } from '@/config/constants';

interface DisclaimerFooterProps {
  lastUpdatedIso?: string;
}

export const DisclaimerFooter: React.FC<DisclaimerFooterProps> = ({ lastUpdatedIso }) => {
  return (
    <footer className="mt-8 mb-6 pt-4 border-t border-slate-800/80 text-[11px] text-slate-500 text-center space-y-1 max-w-4xl mx-auto px-4">
      <p className="text-slate-400">
        Operational decision support for Malta Y-plate drivers. Recommendations are estimates based on available live signals and historical priors; actual passenger demand and earnings may vary.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-slate-500">
        <span>Map data: {OSM_ATTRIBUTION}</span>
        <span>•</span>
        <span>Weather: Open-Meteo</span>
        <span>•</span>
        <span>Traffic: TrafficMalta</span>
        <span>•</span>
        <span>Airport: Malta International Airport</span>
        <span>•</span>
        <span>Events: VisitMalta</span>
      </div>
      {lastUpdatedIso && (
        <p className="text-[10px] text-slate-600 font-mono">
          Last calculation: {new Date(lastUpdatedIso).toLocaleTimeString('en-GB', { timeZone: 'Europe/Malta' })} (Europe/Malta)
        </p>
      )}
    </footer>
  );
};

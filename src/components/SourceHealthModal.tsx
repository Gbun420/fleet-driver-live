'use client';

import React from 'react';
import { X, Activity, CheckCircle2, AlertTriangle, XCircle, Clock } from 'lucide-react';
import { SourceHealthItem } from '@/types/domain';
import { formatMaltaTime } from '@/lib/utils/time';

interface SourceHealthModalProps {
  isOpen: boolean;
  sources: SourceHealthItem[];
  onClose: () => void;
}

export const SourceHealthModal: React.FC<SourceHealthModalProps> = ({
  isOpen,
  sources,
  onClose,
}) => {
  if (!isOpen) return null;

  const getStatusBadge = (status: SourceHealthItem['status']) => {
    switch (status) {
      case 'healthy':
        return (
          <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-950 text-emerald-300 border border-emerald-800 flex items-center gap-1">
            <CheckCircle2 className="w-3 h-3" /> Healthy
          </span>
        );
      case 'stale':
        return (
          <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-950 text-amber-300 border border-amber-800 flex items-center gap-1">
            <Clock className="w-3 h-3" /> Stale Cache
          </span>
        );
      case 'permission_denied':
        return (
          <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-800 text-amber-300 border border-slate-700 flex items-center gap-1">
            <AlertTriangle className="w-3 h-3" /> Denied
          </span>
        );
      case 'unavailable':
      default:
        return (
          <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-red-950 text-red-300 border border-red-800 flex items-center gap-1">
            <XCircle className="w-3 h-3" /> Unavailable
          </span>
        );
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[#111a2e] border border-slate-700 rounded-xl max-w-2xl w-full p-5 shadow-2xl relative max-h-[90vh] overflow-y-auto">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-slate-400 hover:text-white p-1 rounded transition"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2 mb-4 pb-3 border-b border-slate-800">
          <div className="p-2 rounded-lg bg-emerald-950/80 border border-emerald-800 text-emerald-400">
            <Activity className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-white">Live Data Sources Health</h3>
            <p className="text-xs text-slate-400">
              Real-time adapter status, latency, cache freshness, and failure diagnostics
            </p>
          </div>
        </div>

        <div className="space-y-3">
          {sources.map((src, idx) => (
            <div
              key={idx}
              className="p-3 rounded-lg bg-slate-900/60 border border-slate-800/80 flex flex-col gap-2"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-sm text-slate-100">{src.label}</span>
                {getStatusBadge(src.status)}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs text-slate-400 pt-1">
                <div>
                  <span className="text-[10px] text-slate-500 uppercase block">Last Fetched</span>
                  <span className="font-mono text-slate-300">
                    {src.lastSuccessfulFetch ? formatMaltaTime(src.lastSuccessfulFetch) : 'N/A'}
                  </span>
                </div>

                <div>
                  <span className="text-[10px] text-slate-500 uppercase block">Data Age</span>
                  <span className="font-mono text-slate-300">
                    {src.ageSeconds !== undefined ? `${src.ageSeconds}s ago` : 'N/A'}
                  </span>
                </div>

                <div>
                  <span className="text-[10px] text-slate-500 uppercase block">Response Latency</span>
                  <span className="font-mono text-slate-300">
                    {src.latencyMs !== undefined ? `${src.latencyMs} ms` : 'Local'}
                  </span>
                </div>
              </div>

              {src.errorSummary && (
                <div className="mt-1 p-2 rounded bg-red-950/40 border border-red-900/40 text-[11px] text-red-300">
                  <strong>Diagnostic note:</strong> {src.errorSummary}
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="mt-5 pt-3 border-t border-slate-800 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition"
          >
            Close Diagnostics
          </button>
        </div>
      </div>
    </div>
  );
};

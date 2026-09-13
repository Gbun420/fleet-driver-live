'use client';

import React, { useState } from 'react';
import { X, Flame, Check } from 'lucide-react';
import { ZoneId, BoltHeatLevel, ManualBoltHeatObservation } from '@/types/domain';
import { ALL_ZONE_IDS, MALTA_ZONES } from '@/config/zones';

interface BoltHeatModalProps {
  isOpen: boolean;
  currentZoneId: ZoneId;
  activeObservations: ManualBoltHeatObservation[];
  onClose: () => void;
  onSubmit: (zoneId: ZoneId, level: BoltHeatLevel) => void;
}

export const BoltHeatModal: React.FC<BoltHeatModalProps> = ({
  isOpen,
  currentZoneId,
  activeObservations,
  onClose,
  onSubmit,
}) => {
  const [selectedZone, setSelectedZone] = useState<ZoneId>(currentZoneId);
  const [selectedLevel, setSelectedLevel] = useState<BoltHeatLevel>('busy');

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit(selectedZone, selectedLevel);
    onClose();
  };

  const levels: { level: BoltHeatLevel; label: string; desc: string; color: string }[] = [
    { level: 'none', label: 'None', desc: 'No visible heat surge or quiet activity', color: 'border-slate-700 hover:border-slate-500 text-slate-300' },
    { level: 'normal', label: 'Normal', desc: 'Steady incoming requests, standard passenger fares', color: 'border-blue-900/60 hover:border-blue-600 text-blue-300' },
    { level: 'busy', label: 'Busy (Surge / Orange)', desc: 'Back-to-back pings or visible demand indicator', color: 'border-amber-900/80 hover:border-amber-500 text-amber-300' },
    { level: 'very_busy', label: 'Very Busy (High Surge / Red)', desc: 'Intense dispatch requests, strong passenger shortage', color: 'border-red-900 hover:border-red-500 text-red-400' },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[#111a2e] border border-slate-700 rounded-xl max-w-md w-full p-5 shadow-2xl relative">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-slate-400 hover:text-white p-1 rounded transition"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2 mb-2">
          <div className="p-2 rounded-lg bg-amber-950/80 border border-amber-800 text-amber-400">
            <Flame className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-white">Report Bolt Heat</h3>
            <p className="text-xs text-slate-400">
              Driver-supplied demand signal (expires after 15 minutes)
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {/* Target Zone Selection */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Operating Zone
            </label>
            <select
              value={selectedZone}
              onChange={(e) => setSelectedZone(e.target.value as ZoneId)}
              className="w-full bg-slate-950 border border-slate-700 text-white text-xs rounded-lg p-2.5 focus:outline-none focus:border-blue-500"
            >
              {ALL_ZONE_IDS.map((zid) => (
                <option key={zid} value={zid}>
                  {MALTA_ZONES[zid].name}
                </option>
              ))}
            </select>
          </div>

          {/* Heat Level Options */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-2">
              Current App Heat Level
            </label>
            <div className="grid grid-cols-1 gap-2">
              {levels.map((item) => {
                const isChecked = selectedLevel === item.level;
                return (
                  <button
                    type="button"
                    key={item.level}
                    onClick={() => setSelectedLevel(item.level)}
                    className={`p-2.5 rounded-lg border text-left transition flex items-center justify-between ${item.color} ${
                      isChecked ? 'bg-slate-800/80 ring-2 ring-blue-500' : 'bg-slate-900/40'
                    }`}
                  >
                    <div>
                      <span className="font-bold text-xs block">{item.label}</span>
                      <span className="text-[11px] text-slate-400">{item.desc}</span>
                    </div>
                    {isChecked && <Check className="w-4 h-4 text-blue-400 shrink-0 ml-2" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-md transition"
            >
              Save Heat Signal
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

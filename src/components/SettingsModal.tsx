'use client';

import React, { useEffect, useState } from 'react';
import { X, Settings, Download, Upload, FileText, ShieldCheck, Check } from 'lucide-react';
import { DriverSettings } from '@/types/domain';
import { calculateFinancialBreakdown } from '@/lib/engine/finance';
import { exportAllDataJson, importDataJson, exportShiftsCsv, seedSampleShifts, clearAllShifts } from '@/lib/storage/db';

interface SettingsModalProps {
  isOpen: boolean;
  settings: DriverSettings;
  onClose: () => void;
  onSaveSettings: (settings: DriverSettings) => Promise<void>;
  onDataImported: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  settings,
  onClose,
  onSaveSettings,
  onDataImported,
}) => {
  const [form, setForm] = useState<DriverSettings>(settings);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setForm(settings);
  }, [settings, isOpen]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      await onSaveSettings(form);
      setStatusMessage('Settings updated successfully');
      setTimeout(() => setStatusMessage(null), 3000);
    } catch {
      setStatusMessage('Settings could not be saved. Check browser storage and try again.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleExportJson = async () => {
    const json = await exportAllDataJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fleet-driver-live-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportCsv = async () => {
    const csv = await exportShiftsCsv();
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fleet-driver-shifts-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (event) => {
      const content = event.target?.result as string;
      const success = await importDataJson(content);
      if (success) {
        setStatusMessage('Backup imported successfully!');
        onDataImported();
      } else {
        setStatusMessage('Failed to import backup: invalid file format');
      }
    };
    reader.readAsText(file);
  };

  const calculateEffectiveShare = (form: DriverSettings) => {
    return calculateFinancialBreakdown(100, form).effectiveSharePercentage;
  };

  if (!isOpen) return null;

  return (
    <div role="dialog" aria-modal="true" aria-label="Application and financial settings" className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[#111a2e] border border-slate-700 rounded-xl max-w-2xl w-full p-5 shadow-2xl relative max-h-[90vh] overflow-y-auto">
        <button
          aria-label="Close settings"
          onClick={onClose}
          className="absolute top-4 right-4 text-slate-400 hover:text-white p-1 rounded transition"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2 mb-4 pb-3 border-b border-slate-800">
          <div className="p-2 rounded-lg bg-blue-950/80 border border-blue-800 text-blue-400">
            <Settings className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-white">Application &amp; Financial Settings</h3>
            <p className="text-xs text-slate-400">
              Configure commissions, fleet share, targets, and data persistence
            </p>
          </div>
        </div>

        {statusMessage && (
          <div className="mb-4 p-2.5 rounded bg-emerald-950/80 border border-emerald-800 text-emerald-300 text-xs flex items-center gap-2">
            <Check className="w-4 h-4" />
            <span>{statusMessage}</span>
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-4">
          {/* Financial Assumptions */}
          <div className="p-3.5 rounded-lg bg-slate-900/40 border border-slate-800">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300 mb-3">
              Financial Assumptions &amp; Splits
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1">
                  Bolt Platform Commission (%)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max="50"
                  value={form.boltCommissionRate * 100}
                  onChange={(e) =>
                    setForm({ ...form, boltCommissionRate: parseFloat(e.target.value) / 100 })
                  }
                  className="w-full bg-slate-950 border border-slate-700 rounded p-2 text-white font-mono"
                />
                <span className="text-[10px] text-slate-500">Default: 20%</span>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">
                  Fleet Driver Split After Bolt (%)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max="100"
                  value={form.fleetSplitRate * 100}
                  onChange={(e) =>
                    setForm({ ...form, fleetSplitRate: parseFloat(e.target.value) / 100 })
                  }
                  className="w-full bg-slate-950 border border-slate-700 rounded p-2 text-white font-mono"
                />
                <span className="text-[10px] text-slate-500">
                  Default: 50% driver / 50% fleet (electric: 60/40)
                </span>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">
                  Weekly Passenger Fare Target (€)
                </label>
                <input
                  type="number"
                  min="100"
                  step="50"
                  value={form.weeklyPassengerFareTarget}
                  onChange={(e) =>
                    setForm({ ...form, weeklyPassengerFareTarget: parseFloat(e.target.value) })
                  }
                  className="w-full bg-slate-950 border border-slate-700 rounded p-2 text-white font-mono"
                />
                <span className="text-[10px] text-slate-500">Default: €1,900/week</span>
              </div>
            </div>
          </div>

          {/* Vehicle Profile Selection */}
          <div className="p-3.5 rounded-lg bg-slate-900/40 border border-slate-800">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300 mb-3">
              Vehicle Profile
            </h4>
            <p className="text-xs text-slate-400 mb-3">
              Select your vehicle type to apply the correct settlement rates.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                value="electric"
                onClick={() => setForm({ ...form, vehicleProfile: 'electric', fleetSplitRate: 0.6, fuelDeductionRate: 0 })}
                className="px-3 py-2 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 flex items-center gap-1.5 transition electric"
                style={{ background: form.vehicleProfile === 'electric' ? 'rgba(34, 197, 94, 0.2)' : 'transparent' }}
              >
                <span>Electric</span>
                <span className="text-[10px]">60% driver / 40% fleet</span>
              </button>
              <button
                type="button"
                value="hybrid"
                onClick={(e) =>
                  setForm({ ...form, vehicleProfile: 'hybrid', fleetSplitRate: 0.5, fuelDeductionRate: 0.1 })
                }
                className="px-3 py-2 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 flex items-center gap-1.5 transition hybrid"
                style={{ background: form.vehicleProfile === 'hybrid' ? 'rgba(236, 72, 153, 0.2)' : 'transparent' }}
              >
                <span>Hybrid</span>
                <span className="text-[10px]">50% driver / 10% fuel ded.</span>
              </button>
              <button
                type="button"
                value="combustion"
                onClick={(e) =>
                  setForm({ ...form, vehicleProfile: 'combustion', fleetSplitRate: 0.5, fuelDeductionRate: 0.1 })
                }
                className="px-3 py-2 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 flex items-center gap-1.5 transition combustion"
                style={{ background: form.vehicleProfile === 'combustion' ? 'rgba(236, 72, 153, 0.2)' : 'transparent' }}
              >
                <span>Combustion</span>
                <span className="text-[10px]">50% driver / 10% fuel ded.</span>
              </button>
              <button
                type="button"
                value="default"
                onClick={(e) =>
                  setForm({ ...form, vehicleProfile: 'default', fleetSplitRate: 0.5, fuelDeductionRate: 0 })
                }
                className="px-3 py-2 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 flex items-center gap-1.5 transition default"
                style={{ background: form.vehicleProfile === 'default' ? 'rgba(100, 116, 139, 0.2)' : 'transparent' }}
              >
                <span>Default</span>
                <span className="text-[10px]">50% driver</span>
              </button>
            </div>
            <p className="text-xs text-slate-400 mt-2">
              Electric: 60% driver / 40% fleet, no fuel deduction
            </p>
            <p className="text-xs text-slate-400 mt-1">
              Hybrid/Combustion: 50% driver, 10% fuel deduction of driver share
            </p>
          </div>

          {/* Financial Assumptions (continued) */}
          <div className="p-3.5 rounded-lg bg-slate-900/40 border border-slate-800">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300 mb-3">
              Fare Targets &amp; Reserves
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1">
                  Personal Tax / NI Reserve (%)
                </label>
                <input
                  type="number"
                  min="0"
                  max="50"
                  step="1"
                  value={form.taxReservePercentage}
                  onChange={(e) =>
                    setForm({ ...form, taxReservePercentage: parseFloat(e.target.value) })
                  }
                  className="w-full bg-slate-950 border border-slate-700 rounded p-2 text-white font-mono"
                />
                <span className="text-[10px] text-slate-500">Optional user reserve (not statutory tax owed)</span>
              </div>
            </div>
          </div>

          {/* Operational Engine Tuning */}
          <div className="p-3.5 rounded-lg bg-slate-900/40 border border-slate-800">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300 mb-3">
              Operational Engine Parameters
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1">
                  Preferred Navigation App
                </label>
                <select
                  value={form.preferredNavigation}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      preferredNavigation:
                        e.target.value as DriverSettings['preferredNavigation'],
                    })
                  }
                  className="w-full bg-slate-950 border border-slate-700 rounded p-2 text-white"
                >
                  <option value="google">Google Maps</option>
                  <option value="apple">Apple Maps</option>
                  <option value="waze">Waze</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">
                  Hysteresis Stability Threshold (pts)
                </label>
                <input
                  type="number"
                  min="2"
                  max="15"
                  value={form.hysteresisThresholdPoints}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      hysteresisThresholdPoints: parseInt(e.target.value, 10),
                    })
                  }
                  className="w-full bg-slate-950 border border-slate-700 rounded p-2 text-white font-mono"
                />
                <span className="text-[10px] text-slate-500">
                  Points challenger must exceed to switch top recommendation
                </span>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">
                  Airport Passenger Exit Lag (minutes)
                </label>
                <input
                  type="number"
                  min="10"
                  max="60"
                  value={form.passengerExitLagMinutes}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      passengerExitLagMinutes: parseInt(e.target.value, 10),
                    })
                  }
                  className="w-full bg-slate-950 border border-slate-700 rounded p-2 text-white font-mono"
                />
                <span className="text-[10px] text-slate-500">
                  Expected time for passengers to reach taxi pickup curb
                </span>
              </div>
            </div>
          </div>

          {/* Effective Share Highlight */}
          <div className="mt-3 pt-2.5 border-t border-slate-800 text-xs text-slate-300 flex items-center justify-between font-mono">
            <span>Effective Driver Share:</span>
            <span className="text-emerald-400 font-bold">
              {calculateEffectiveShare(form)}% of passenger fares
            </span>
          </div>

          {/* Backup & Export Section */}
          <div className="p-3.5 rounded-lg bg-slate-900/40 border border-slate-800">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300 mb-3">
              Data Management &amp; Migration
            </h4>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportJson}
                className="px-3 py-2 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 flex items-center gap-1.5 transition"
              >
                <Download className="w-3.5 h-3.5" /> Export JSON Backup
              </button>
              <button
                type="button"
                onClick={handleExportCsv}
                className="px-3 py-2 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 flex items-center gap-1.5 transition"
              >
                <FileText className="w-3.5 h-3.5" /> Export Shifts CSV
              </button>
              <label
                className="px-3 py-2 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 flex items-center gap-1.5 cursor-pointer transition"
              >
                <Upload className="w-3.5 h-3.5" /> Import JSON Backup
                <input
                  type="file"
                  accept=".json"
                  onChange={handleImportJson}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={async () => {
                  const count = await seedSampleShifts();
                  setStatusMessage(`Loaded ${count} sample Malta shifts into history!`);
                  onDataImported();
                }}
                className="px-3 py-2 rounded bg-blue-950/70 hover:bg-blue-900 text-blue-300 text-xs font-semibold border border-blue-800/80 flex items-center gap-1.5 transition"
              >
                Load Sample Shift History
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (confirm('Clear all recorded shifts?')) {
                    await clearAllShifts();
                    setStatusMessage('Cleared all shift records.');
                    onDataImported();
                  }
                }}
                className="px-3 py-2 rounded bg-red-950/50 hover:bg-red-900 text-red-300 text-xs font-semibold border border-red-900/60 flex items-center gap-1.5 transition ml-auto"
              >
                Clear Shifts
              </button>
            </div>
          </div>

          {/* Privacy & Confidentiality Notice */}
          <div className="p-3.5 rounded-lg bg-slate-900/60 border border-slate-800/80 text-xs text-slate-400 space-y-1.5">
            <div className="flex items-center gap-1.5 text-slate-200 font-semibold text-xs">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>Privacy &amp; Local Storage Commitment</span>
            </div>
            <p className="text-[11px] leading-relaxed">
              Your device location is used exclusively in memory to compute distances to Malta operating zones. Raw continuous GPS tracking history is never saved or transmitted remotely.
            </p>
            <p className="text-[11px] leading-relaxed">
              All shift records, logged earnings, and preference overrides remain saved locally inside your browser (IndexedDB).
            </p>
          </div>

          {/* Save Button */}
          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold shadow-md transition disabled:opacity-50"
            >
              Save Changes
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
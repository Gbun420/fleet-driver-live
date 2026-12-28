import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '@/config/constants';

const { put, get, getAllFromIndex } = vi.hoisted(() => ({
  put: vi.fn(), get: vi.fn(), getAllFromIndex: vi.fn(),
}));
vi.mock('idb', () => ({ openDB: vi.fn(async () => ({ put, get, getAllFromIndex })) }));
import { saveDriverSettings, exportShiftsCsv } from '@/lib/storage/db';

describe('settings persistence and CSV', () => {
  beforeEach(() => {
    vi.stubGlobal('window', {});
    vi.clearAllMocks();
  });

  it('writes settings to the named IndexedDB store', async () => {
    await saveDriverSettings(DEFAULT_SETTINGS);
    expect(put).toHaveBeenCalledWith('settings', DEFAULT_SETTINGS, 'driver_settings');
  });

  it('propagates a failed write rather than reporting success', async () => {
    put.mockRejectedValueOnce(new Error('quota exceeded'));
    await expect(saveDriverSettings(DEFAULT_SETTINGS)).rejects.toThrow('quota exceeded');
  });

  it('exports the configured default split and escapes quoted notes', async () => {
    get.mockResolvedValue({ ...DEFAULT_SETTINGS, fleetSplitRate: 0.6 });
    getAllFromIndex.mockResolvedValue([{
      id: 's1', startTime: '2026-12-28T08:00:00Z', onlineDurationMinutes: 60,
      passengerFares: 100, tips: 0, tripsCount: 1, primaryZoneId: 'sliema-gzira',
      notes: 'He said "hello", then left',
    }]);
    const csv = await exportShiftsCsv();
    expect(csv).toContain(',20.00,32.00,0.00,0.00,48.00,');
    expect(csv).toContain('"He said ""hello"", then left"');
  });
});

import { describe, it, expect, vi } from 'vitest';
import { requestSharedLiveData } from '@/lib/client/recommendation';

describe('debug validation', () => {
  it('rejects empty body', async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) });
    await expect(requestSharedLiveData(25, new AbortController().signal, fetcher)).rejects.toThrow('Invalid live feed response');
  });
});

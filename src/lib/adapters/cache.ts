interface CacheEntry<T> {
  data: T;
  fetchedAt: string; // ISO
  freshUntil: number; // Unix timestamp ms
  staleUntil: number; // Unix timestamp ms
}

class ServerCache {
  private store: Map<string, CacheEntry<unknown>> = new Map();

  get<T>(key: string): { data: T | null; isFresh: boolean; isStale: boolean; fetchedAt?: string } {
    const entry = this.store.get(key) as CacheEntry<T> | undefined;
    if (!entry) {
      return { data: null, isFresh: false, isStale: false };
    }

    const now = Date.now();
    const isFresh = now < entry.freshUntil;
    const isStale = !isFresh && now < entry.staleUntil;

    if (!isFresh && !isStale) {
      // Expired completely
      return { data: null, isFresh: false, isStale: false };
    }

    return {
      data: entry.data,
      isFresh,
      isStale,
      fetchedAt: entry.fetchedAt,
    };
  }

  set<T>(key: string, data: T, freshSeconds: number, staleToleranceSeconds: number): void {
    const now = Date.now();
    this.store.set(key, {
      data,
      fetchedAt: new Date(now).toISOString(),
      freshUntil: now + freshSeconds * 1000,
      staleUntil: now + (freshSeconds + staleToleranceSeconds) * 1000,
    });
  }

  clear(key?: string): void {
    if (key) {
      this.store.delete(key);
    } else {
      this.store.clear();
    }
  }
}

// Global server singleton
export const serverCache = new ServerCache();

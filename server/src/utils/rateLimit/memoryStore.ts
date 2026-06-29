import type { RateLimitStore, RateLimitResult } from "./store";

interface WindowEntry {
  count: number;
  resetAt: number;
}

export class MemoryStore implements RateLimitStore {
  private windows = new Map<string, WindowEntry>();
  private sweepInterval: ReturnType<typeof setInterval>;

  constructor(sweepMs = 60000) {
    this.sweepInterval = setInterval(() => this.sweep(), sweepMs);
    this.sweepInterval.unref();
  }

  hit(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
    const now = Date.now();
    const entry = this.windows.get(key);

    if (!entry || now >= entry.resetAt) {
      this.windows.set(key, { count: 1, resetAt: now + windowMs });
      return Promise.resolve({ allowed: true, remaining: limit - 1, resetAt: now + windowMs });
    }

    entry.count += 1;
    const allowed = entry.count <= limit;
    const remaining = Math.max(0, limit - entry.count);
    return Promise.resolve({ allowed, remaining, resetAt: entry.resetAt });
  }

  private sweep(): void {
    const now = Date.now();
    for (const [key, entry] of this.windows) {
      if (now >= entry.resetAt) {
        this.windows.delete(key);
      }
    }
  }

  destroy(): void {
    clearInterval(this.sweepInterval);
  }
}

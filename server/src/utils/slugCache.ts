import { performance } from "node:perf_hooks";
import { env } from "./env";
import type { LinkRule } from "../api/Lnkify/lnkify/ext/rules";

export interface SlugCacheValue {
  target: string;
  id: string;
  enableTracking: boolean;
  /** Owning user id, or null for anonymous links. */
  ownerUserId: string | null;
  /** Cheap hint: does the owner have at least one enabled webhook. */
  hasWebhooks: boolean;
  /** Smart-routing rules; empty when the link has none. */
  rules: LinkRule[];
}

interface CacheEntry extends SlugCacheValue {
  expiresAt: number;
}

// Monotonic milliseconds since an arbitrary origin. Immune to wall-clock jumps
// (NTP step, DST, manual clock changes) that could otherwise prematurely expire
// or over-extend cache entries when using Date.now(). performance.now() is a
// plain float and allocates nothing, unlike hrtime.bigint() which mints a BigInt
// on every redirect-hot-path get()/set().
function monotonicMs(): number {
  return performance.now();
}

// Cache keys are `${host}:${slug}` (see routes/all.ts); hosts and slugs never
// contain ':'. A bare-slug key (no ':') is also supported. The slug portion is
// everything after the first ':' (or the whole key if none).
function slugOf(key: string): string {
  const i = key.indexOf(":");
  return i === -1 ? key : key.slice(i + 1);
}

class SlugCache {
  private cache = new Map<string, CacheEntry>();
  // Secondary index: slug → set of full cache keys, so deleteBySlug is
  // O(matching keys) instead of scanning the whole cache on every link mutation.
  private bySlug = new Map<string, Set<string>>();
  private ttlMs: number;
  private maxSize: number;

  constructor() {
    this.ttlMs = env.SLUG_CACHE_TTL_MS;
    this.maxSize = env.SLUG_CACHE_MAX_SIZE;
  }

  private indexAdd(key: string): void {
    const slug = slugOf(key);
    let set = this.bySlug.get(slug);
    if (!set) {
      set = new Set();
      this.bySlug.set(slug, set);
    }
    set.add(key);
  }

  private indexRemove(key: string): void {
    const slug = slugOf(key);
    const set = this.bySlug.get(slug);
    if (set) {
      set.delete(key);
      if (set.size === 0) this.bySlug.delete(slug);
    }
  }

  // Single removal path so the cache and the secondary index never diverge.
  private evict(key: string): void {
    this.cache.delete(key);
    this.indexRemove(key);
  }

  get(key: string): SlugCacheValue | null {
    const entry = this.cache.get(key);
    if (!entry) return null;
    if (monotonicMs() > entry.expiresAt) {
      this.evict(key);
      return null;
    }
    // Refresh recency: re-insert so this entry moves to the end of the Map's
    // insertion order, making the front (evicted first) the true LRU rather than
    // merely the oldest-inserted. (The index is unaffected — same key.)
    this.cache.delete(key);
    this.cache.set(key, entry);
    return {
      target: entry.target,
      id: entry.id,
      enableTracking: entry.enableTracking,
      ownerUserId: entry.ownerUserId,
      hasWebhooks: entry.hasWebhooks,
      rules: entry.rules,
    };
  }

  set(key: string, value: SlugCacheValue): void {
    if (!this.cache.has(key) && this.cache.size >= this.maxSize) {
      const keys = this.cache.keys();
      const toDelete = Math.ceil(this.maxSize * 0.1);
      for (let i = 0; i < toDelete; i++) {
        const next = keys.next();
        if (next.done) break;
        this.evict(next.value);
      }
    }
    this.cache.set(key, {
      target: value.target,
      id: value.id,
      enableTracking: value.enableTracking,
      ownerUserId: value.ownerUserId,
      hasWebhooks: value.hasWebhooks,
      rules: value.rules,
      expiresAt: monotonicMs() + this.ttlMs,
    });
    this.indexAdd(key);
  }

  delete(key: string): void {
    this.evict(key);
  }

  // Invalidate every cached entry for a slug regardless of the host it was
  // cached under. A bare `delete(slug)` never matched the `${host}:${slug}`
  // keys, so links served stale targets until TTL. Uses the secondary index so
  // this is O(matching keys), not a full-cache scan per mutation.
  // Each `evict` → `indexRemove` cleans up the empty set, but we explicitly
  // delete here as a belt-and-suspenders guard so the secondary index never
  // retains an empty set after a batch invalidation.
  deleteBySlug(slug: string): void {
    const keys = this.bySlug.get(slug);
    if (!keys) return;
    for (const key of [...keys]) this.evict(key);
    this.bySlug.delete(slug);
  }

  get size(): number {
    return this.cache.size;
  }
}

export const slugCache = new SlugCache();

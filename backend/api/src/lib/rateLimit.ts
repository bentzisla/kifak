export type RateLimitResult = { ok: true } | { ok: false; retryAfterSeconds: number };

export type RateLimiter = {
  /** Records one request for `key` and says whether it is within `limit` requests per `windowMs`. */
  hit(key: string, limit: number, windowMs: number, nowMs: number): RateLimitResult;
};

type Entry = { windowMs: number; hits: number[] };

/**
 * Best-effort sliding-window limiter, held in memory.
 *
 * It is PER ISOLATE: Cloudflare may run several isolates of the Worker (in several locations), each with its own
 * counters, and an isolate can be recycled at any time, so the real limit is a multiple of `limit` and an attacker
 * who spreads requests over isolates is not stopped. It exists to blunt a single noisy client or a buggy retry loop,
 * not to be a security boundary. A hard limit needs a Durable Object or Cloudflare's rate-limiting rules (a later step).
 *
 * Memory is bounded: at most `limit` timestamps per key and `maxKeys` keys (least recently used keys are dropped).
 * Rejected requests are not recorded, so a client that keeps hammering gets through again as soon as its oldest hit expires.
 */
export function createRateLimiter(maxKeys = 5_000): RateLimiter {
  const entries = new Map<string, Entry>();

  function makeRoom(nowMs: number): void {
    for (const [key, e] of entries) {
      const newest = e.hits[e.hits.length - 1] ?? 0;
      if (newest <= nowMs - e.windowMs) entries.delete(key);
    }
    // Map iterates in insertion order and `hit` re-inserts a key on every use, so the first keys are the least recently used.
    for (const key of entries.keys()) {
      if (entries.size < maxKeys) break;
      entries.delete(key);
    }
  }

  return {
    hit(key, limit, windowMs, nowMs) {
      const entry = entries.get(key) ?? { windowMs, hits: [] };
      entry.windowMs = windowMs;
      const cutoff = nowMs - windowMs;
      let drop = 0;
      while (drop < entry.hits.length && (entry.hits[drop] ?? 0) <= cutoff) drop++;
      if (drop > 0) entry.hits.splice(0, drop);

      if (entry.hits.length >= limit) {
        entries.delete(key);
        entries.set(key, entry);
        const oldest = entry.hits[0] ?? nowMs;
        return { ok: false, retryAfterSeconds: Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000)) };
      }
      entry.hits.push(nowMs);
      entries.delete(key);
      if (entries.size >= maxKeys) makeRoom(nowMs);
      entries.set(key, entry);
      return { ok: true };
    },
  };
}

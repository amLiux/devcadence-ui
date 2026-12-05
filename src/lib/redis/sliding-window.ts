import { randomUUID } from "node:crypto";

/**
 * Sorted-set sliding window shared by the webhook and login limiters.
 *
 * Only the mechanic lives here. What an unavailable or blocked result means is
 * a caller decision: webhooks fall back to memory, login returns 503. The store
 * is a minimal interface so it can be exercised with a fake, no Redis needed.
 */

export interface SlidingWindowPipeline {
  zremrangebyscore(key: string, min: number, max: number): SlidingWindowPipeline;
  zcard(key: string): SlidingWindowPipeline;
  exec(): Promise<Array<[Error | null, unknown]> | null>;
}

export interface SlidingWindowStore {
  pipeline(): SlidingWindowPipeline;
  zadd(key: string, score: number, member: string): Promise<unknown>;
  pexpire(key: string, milliseconds: number): Promise<unknown>;
  zrange(key: string, start: number, stop: number, withScores: "WITHSCORES"): Promise<string[]>;
}

export interface SlidingWindowDecision {
  allowed: boolean;
  retryAfter?: number;
}

/**
 * Consumes one slot in the window. Entries older than the window are pruned
 * before counting, so the limit applies to a real sliding window and not a
 * fixed bucket.
 */
export async function consumeSlidingWindow(
  store: SlidingWindowStore,
  key: string,
  limit: number,
  windowMs: number,
): Promise<SlidingWindowDecision> {
  const now = Date.now();
  const windowStart = now - windowMs;

  const pipeline = store.pipeline();
  pipeline.zremrangebyscore(key, 0, windowStart);
  pipeline.zcard(key);
  const results = await pipeline.exec();
  const current = (results?.[1]?.[1] as number | undefined) ?? 0;

  if (current >= limit) {
    const oldest = await store.zrange(key, 0, 0, "WITHSCORES");
    const oldestTs = Number.parseInt(oldest[1] || "0", 10);
    return {
      allowed: false,
      retryAfter: Math.max(1, Math.ceil((oldestTs + windowMs - now) / 1000)),
    };
  }

  await store.zadd(key, now, `${now}:${randomUUID()}`);
  await store.pexpire(key, windowMs);
  return { allowed: true };
}

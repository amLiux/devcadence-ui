import { createRedisClient } from "@/lib/redis/client";
import { consumeSlidingWindow } from "@/lib/redis/sliding-window";

interface RateLimitConfig {
  requests?: number;
  windowSeconds?: number;
}

interface RateLimitResult {
  allowed: boolean;
  retryAfter?: number;
}

const memoryWindows = new Map<string, number[]>();

function checkMemoryRateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  const timestamps = memoryWindows.get(key) || [];
  const valid = timestamps.filter((t) => now - t < windowMs);

  if (valid.length < limit) {
    valid.push(now);
    memoryWindows.set(key, valid);
    return { allowed: true };
  }

  const oldest = valid[0];
  const retryAfter = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
  return { allowed: false, retryAfter };
}

async function checkRedisRateLimit(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
  const redis = createRedisClient();
  try {
    await redis.connect();
  } catch {
    return checkMemoryRateLimit(key, limit, windowMs);
  }

  try {
    return await consumeSlidingWindow(redis, `ratelimit:${key}`, limit, windowMs);
  } catch {
    return checkMemoryRateLimit(key, limit, windowMs);
  } finally {
    redis.disconnect();
  }
}

export async function checkRateLimit(key: string, config: RateLimitConfig): Promise<RateLimitResult> {
  const limit = config.requests ? parseInt(String(config.requests), 10) : 0;
  if (!limit || limit <= 0) return { allowed: true };

  const windowSeconds = config.windowSeconds ? parseInt(String(config.windowSeconds), 10) : 60;
  const windowMs = Math.max(1000, windowSeconds * 1000);

  return checkRedisRateLimit(key, limit, windowMs);
}

export function formatRateLimitConfig(config: RateLimitConfig): string {
  if (!config.requests) return "Unlimited";
  return `${config.requests} req / ${config.windowSeconds || 60}s`;
}

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  consumeSlidingWindow,
  type SlidingWindowPipeline,
  type SlidingWindowStore,
} from "./sliding-window";

interface Entry {
  score: number;
  member: string;
}

function createFakeStore(): { store: SlidingWindowStore; sets: Map<string, Entry[]> } {
  const sets = new Map<string, Entry[]>();

  const store: SlidingWindowStore = {
    pipeline() {
      let key = "";
      let pruneMax = 0;
      let prune = false;

      const chain: SlidingWindowPipeline = {
        zremrangebyscore(nextKey, _min, max) {
          key = nextKey;
          pruneMax = max;
          prune = true;
          return chain;
        },
        zcard(nextKey) {
          key = nextKey;
          return chain;
        },
        async exec() {
          const entries = sets.get(key) ?? [];
          const kept = prune ? entries.filter((entry) => entry.score > pruneMax) : entries;
          sets.set(key, kept);
          return [
            [null, 0],
            [null, kept.length],
          ];
        },
      };

      return chain;
    },

    async zadd(key, score, member) {
      const entries = sets.get(key) ?? [];
      entries.push({ score, member });
      sets.set(key, entries);
      return 1;
    },

    async pexpire() {
      return 1;
    },

    async zrange(key) {
      const entries = [...(sets.get(key) ?? [])].sort((a, b) => a.score - b.score);
      const oldest = entries[0];
      return oldest ? [oldest.member, String(oldest.score)] : [];
    },
  };

  return { store, sets };
}

const WINDOW_MS = 60_000;

describe("consumeSlidingWindow", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-05T00:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("allows up to the limit", async () => {
    const { store } = createFakeStore();

    expect(await consumeSlidingWindow(store, "k", 2, WINDOW_MS)).toEqual({ allowed: true });
    expect(await consumeSlidingWindow(store, "k", 2, WINDOW_MS)).toEqual({ allowed: true });
  });

  it("blocks the next attempt with a Retry-After inside the window", async () => {
    const { store } = createFakeStore();
    await consumeSlidingWindow(store, "k", 2, WINDOW_MS);
    await consumeSlidingWindow(store, "k", 2, WINDOW_MS);

    const decision = await consumeSlidingWindow(store, "k", 2, WINDOW_MS);

    expect(decision.allowed).toBe(false);
    expect(decision.retryAfter).toBeGreaterThan(0);
    expect(decision.retryAfter).toBeLessThanOrEqual(WINDOW_MS / 1000);
  });

  it("prunes entries once the window passes", async () => {
    const { store } = createFakeStore();
    await consumeSlidingWindow(store, "k", 1, WINDOW_MS);
    expect((await consumeSlidingWindow(store, "k", 1, WINDOW_MS)).allowed).toBe(false);

    vi.advanceTimersByTime(WINDOW_MS + 1);

    expect((await consumeSlidingWindow(store, "k", 1, WINDOW_MS)).allowed).toBe(true);
  });

  it("counts down the Retry-After as the window drains", async () => {
    const { store } = createFakeStore();
    await consumeSlidingWindow(store, "k", 1, WINDOW_MS);
    const first = await consumeSlidingWindow(store, "k", 1, WINDOW_MS);

    vi.advanceTimersByTime(30_000);
    const later = await consumeSlidingWindow(store, "k", 1, WINDOW_MS);

    expect(first.retryAfter).toBeDefined();
    expect(later.retryAfter).toBeDefined();
    expect(later.retryAfter!).toBeLessThan(first.retryAfter!);
  });

  it("keeps one member per attempt even within the same millisecond", async () => {
    const { store, sets } = createFakeStore();

    await consumeSlidingWindow(store, "k", 5, WINDOW_MS);
    await consumeSlidingWindow(store, "k", 5, WINDOW_MS);

    const members = (sets.get("k") ?? []).map((entry) => entry.member);
    expect(new Set(members).size).toBe(2);
  });

  it("does not add a member when blocked", async () => {
    const { store, sets } = createFakeStore();
    await consumeSlidingWindow(store, "k", 1, WINDOW_MS);
    await consumeSlidingWindow(store, "k", 1, WINDOW_MS);

    expect(sets.get("k")).toHaveLength(1);
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

const fake = vi.hoisted(() => {
  const queueInstance = {
    getRepeatableJobs: vi.fn(async () => [] as Array<{ name?: string; pattern?: string }>),
    add: vi.fn(async () => ({ id: "job-1" })),
    removeRepeatable: vi.fn(async () => undefined),
  };
  return {
    queueInstance,
    Queue: vi.fn(function MockQueue() {
      return queueInstance;
    }),
    findMany: vi.fn(async () => []),
  };
});

vi.mock("bullmq", () => ({ Queue: fake.Queue }));
vi.mock("@/lib/db", () => ({ prisma: { workflow: { findMany: fake.findMany } } }));

import { syncSchedules } from "./scheduler";

describe("scheduler queue lifecycle", () => {
  beforeEach(() => {
    fake.Queue.mockClear();
    fake.findMany.mockClear();
    fake.queueInstance.getRepeatableJobs.mockClear();
  });

  it("does not create a BullMQ queue at import time", () => {
    expect(fake.Queue).not.toHaveBeenCalled();
  });

  it("creates the queue on first use and reuses it", async () => {
    await syncSchedules();
    await syncSchedules();

    expect(fake.Queue).toHaveBeenCalledTimes(1);
    expect(fake.queueInstance.getRepeatableJobs).toHaveBeenCalledTimes(2);
  });
});

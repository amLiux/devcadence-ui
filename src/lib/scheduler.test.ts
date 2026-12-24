import { beforeEach, describe, expect, it, vi } from "vitest";

type FakeScheduler = { key?: string; name?: string; pattern?: string };

const fake = vi.hoisted(() => {
  const queueInstance = {
    getJobSchedulers: vi.fn(async () => [] as FakeScheduler[]),
    upsertJobScheduler: vi.fn(async () => ({ id: "job-1" })),
    removeJobScheduler: vi.fn(async () => true),
  };
  return {
    queueInstance,
    Queue: vi.fn(function MockQueue() {
      return queueInstance;
    }),
    findMany: vi.fn(async () => [] as unknown[]),
  };
});

vi.mock("bullmq", () => ({ Queue: fake.Queue }));
vi.mock("@/lib/db", () => ({ prisma: { workflow: { findMany: fake.findMany } } }));

import { registerSchedule, syncSchedules, unregisterSchedule } from "./scheduler";

function workflow(id: string, cron: string) {
  return {
    id,
    status: "active",
    variables: {},
    nodes: JSON.stringify([
      {
        id: `${id}-schedule`,
        data: { title: "Schedule", type: "Trigger", metadata: { cron } },
      },
    ]),
  };
}

describe("scheduler queue lifecycle", () => {
  beforeEach(() => {
    fake.Queue.mockClear();
    fake.findMany.mockReset();
    fake.findMany.mockResolvedValue([]);
    fake.queueInstance.getJobSchedulers.mockReset();
    fake.queueInstance.getJobSchedulers.mockResolvedValue([]);
    fake.queueInstance.upsertJobScheduler.mockClear();
    fake.queueInstance.removeJobScheduler.mockClear();
  });

  it("does not create a BullMQ queue at import time", () => {
    expect(fake.Queue).not.toHaveBeenCalled();
  });

  it("creates the queue on first use and reuses it", async () => {
    await syncSchedules();
    await syncSchedules();

    expect(fake.Queue).toHaveBeenCalledTimes(1);
    expect(fake.queueInstance.getJobSchedulers).toHaveBeenCalledTimes(2);
  });

  it("registers a schedule as a Job Scheduler with its workflow payload", async () => {
    await registerSchedule("wf-1", "wf-1", { type: "schedule", cron: "0 9 * * *" });

    expect(fake.queueInstance.upsertJobScheduler).toHaveBeenCalledWith(
      "wf-1",
      { pattern: "0 9 * * *" },
      { name: "wf-1", data: { workflowId: "wf-1", source: "schedule" } },
    );
  });

  it("skips upserting when the same scheduler and cron are already registered", async () => {
    fake.queueInstance.getJobSchedulers.mockResolvedValue([
      { key: "wf-1", name: "wf-1", pattern: "0 9 * * *" },
    ]);

    await registerSchedule("wf-1", "wf-1", { type: "schedule", cron: "0 9 * * *" });

    expect(fake.queueInstance.upsertJobScheduler).not.toHaveBeenCalled();
  });

  it("removes the workflow scheduler and listener schedulers without touching others", async () => {
    fake.queueInstance.getJobSchedulers.mockResolvedValue([
      { key: "wf-1", name: "wf-1", pattern: "0 9 * * *" },
      { key: "discord-listen:wf-1:123", pattern: "* * * * *" },
      { key: "gmail-listen:wf-1:abc", pattern: "*/5 * * * *" },
      { key: "calendar-listen:wf-1:def", pattern: "0 * * * *" },
      { key: "wf-10", pattern: "0 9 * * *" },
    ]);

    await unregisterSchedule("wf-1");

    expect(fake.queueInstance.removeJobScheduler.mock.calls).toEqual([
      ["wf-1"],
      ["discord-listen:wf-1:123"],
      ["gmail-listen:wf-1:abc"],
      ["calendar-listen:wf-1:def"],
    ]);
  });

  it("syncs workflows by removing stale or changed schedulers and upserting desired ones", async () => {
    fake.findMany.mockResolvedValue([
      workflow("wf-1", "0 9 * * *"),
      workflow("wf-2", "*/15 * * * *"),
    ]);
    fake.queueInstance.getJobSchedulers.mockResolvedValue([
      { key: "wf-1", name: "wf-1", pattern: "0 9 * * *" },
      { key: "wf-2", name: "wf-2", pattern: "0 9 * * *" },
      { key: "stale", name: "stale", pattern: "0 1 * * *" },
    ]);

    await syncSchedules();

    expect(fake.queueInstance.removeJobScheduler.mock.calls).toEqual([["wf-2"], ["stale"]]);
    expect(fake.queueInstance.upsertJobScheduler).toHaveBeenCalledTimes(1);
    expect(fake.queueInstance.upsertJobScheduler).toHaveBeenCalledWith(
      "wf-2",
      { pattern: "*/15 * * * *" },
      { name: "wf-2", data: { workflowId: "wf-2", source: "schedule" } },
    );
  });
});

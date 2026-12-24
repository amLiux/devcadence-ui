import { beforeEach, describe, expect, it, vi } from "vitest";
import { executeNode } from "./execute-node";
import type { EditorNode } from "@/lib/types";

const mocks = vi.hoisted(() => ({
  handler: vi.fn(),
  createLog: vi.fn(),
}));

vi.mock("@/lib/workflows/node-handlers", () => ({
  TITLE_HANDLERS: { "Test Node": mocks.handler },
}));

vi.mock("@/lib/db", () => ({
  prisma: { workflowLog: { create: mocks.createLog } },
}));

function node(id = "node-1"): EditorNode {
  return {
    id,
    type: "cardNode",
    position: { x: 0, y: 0 },
    data: {
      title: "Test Node",
      description: "",
      type: "Action",
      completed: false,
      current: false,
      metadata: {},
    },
  };
}

beforeEach(() => {
  mocks.handler.mockReset();
  mocks.createLog.mockReset();
});

describe("executeNode", () => {
  it("synthesizes logs when a handler returns an empty logs array", async () => {
    mocks.handler.mockResolvedValue({
      success: true,
      message: "Fetched 2 items",
      data: { items: [1, 2] },
      logs: [],
    });

    const { debugLog } = await executeNode(node(), undefined);

    expect(debugLog.success).toBe(true);
    expect(debugLog.logs).toEqual([
      expect.objectContaining({ type: "info", message: "Starting Test Node..." }),
      expect.objectContaining({ type: "success", message: "Fetched 2 items" }),
      expect.objectContaining({
        type: "info",
        message: `Output: ${JSON.stringify({ items: [1, 2] }, null, 2)}`,
      }),
    ]);
  });

  it("keeps handler logs when they are present", async () => {
    const handlerLogs = [
      { type: "info" as const, message: "handler start", timestamp: "2026-12-18T00:00:00.000Z" },
    ];
    mocks.handler.mockResolvedValue({
      success: true,
      message: "Done",
      data: { ok: true },
      logs: handlerLogs,
    });

    const { debugLog } = await executeNode(node(), undefined);

    expect(debugLog.logs).toEqual(handlerLogs);
  });
});

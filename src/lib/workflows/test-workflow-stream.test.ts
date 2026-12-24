import { beforeEach, describe, expect, it, vi } from "vitest";
import { runTestWorkflowStream } from "./test-workflow-stream";
import type { EditorNode, NodeDebugLog } from "@/lib/types";

const mocks = vi.hoisted(() => ({
  runGraph: vi.fn(),
  updateRun: vi.fn(),
}));

vi.mock("./run-graph", () => ({ runGraph: mocks.runGraph }));

vi.mock("@/lib/db", () => ({
  prisma: { workflowRun: { update: mocks.updateRun } },
}));

function node(id: string, title: string): EditorNode {
  return {
    id,
    type: "cardNode",
    position: { x: 0, y: 0 },
    data: {
      title,
      description: "",
      type: "Action",
      completed: false,
      current: false,
      metadata: {},
    },
  };
}

const step: NodeDebugLog = {
  nodeId: "rss-1",
  title: "Fetch RSS Feed",
  success: true,
  logs: [{ type: "success", message: "Fetched 2 items", timestamp: "2026-12-18T00:00:00.000Z" }],
};

beforeEach(() => {
  mocks.runGraph.mockReset();
  mocks.updateRun.mockReset();
});

describe("runTestWorkflowStream", () => {
  it("emits and persists context entries shaped with output", async () => {
    const outputData = { items: [{ title: "Story" }], feeds: [], warnings: [] };
    mocks.runGraph.mockResolvedValue({
      stepResults: [step],
      nodeOutputs: new Map([
        ["rss-1", { data: outputData, success: true, error: null }],
      ]),
    });
    const enqueue = vi.fn();

    await runTestWorkflowStream({
      runId: "run-1",
      nodes: [node("rss-1", "Fetch RSS Feed")],
      edges: [],
      enqueue,
    });

    const expectedContext = {
      "rss-1": {
        name: "Fetch RSS Feed",
        output: outputData,
        success: true,
        error: null,
      },
    };

    expect(mocks.updateRun).toHaveBeenCalledWith({
      where: { id: "run-1" },
      data: expect.objectContaining({
        status: "success",
        nodeOutputs: expectedContext,
      }),
    });
    expect(enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "result",
        success: true,
        context: expectedContext,
        runId: "run-1",
      }),
    );
  });
});

import { describe, it, expect, vi, beforeEach } from "vitest";
import { executeSubWorkflow } from "./execute-sub-workflow";

const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  createRun: vi.fn(),
  updateRun: vi.fn(),
  runGraph: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    workflow: { findUnique: mocks.findUnique },
    workflowRun: { create: mocks.createRun, update: mocks.updateRun },
  },
}));

vi.mock("./run-graph", () => ({ runGraph: mocks.runGraph }));

const inputNode = {
  id: "input",
  data: { title: "Input", metadata: { inputName_1: "loop" } },
};
const returnNode = {
  id: "return",
  data: { title: "Return", metadata: {} },
};

const workflowRow = {
  id: "wf-1",
  type: "sub-workflow",
  nodes: JSON.stringify([inputNode, returnNode]),
  edges: JSON.stringify([{ id: "e1", source: "input", target: "return" }]),
  variables: { env: "prod" },
};

const successStepResults = [
  { nodeId: "input", title: "Input", success: true, logs: [] },
  { nodeId: "return", title: "Return", success: true, logs: [] },
];

function graphState(
  overrides: {
    output?: unknown;
    stepResults?: unknown[];
    lastResult?: unknown;
  } = {},
) {
  const nodeOutputs = new Map<string, unknown>();
  if (overrides.output !== undefined) {
    nodeOutputs.set("return", { data: overrides.output, success: true, error: null });
  }
  return {
    runId: "run-1",
    variables: {},
    nodeOutputs,
    stepResults: overrides.stepResults ?? successStepResults,
    visited: new Set(["input", "return"]),
    stepNr: 2,
    lastResult: overrides.lastResult ?? null,
  };
}

beforeEach(() => {
  mocks.findUnique.mockReset();
  mocks.createRun.mockReset();
  mocks.updateRun.mockReset();
  mocks.runGraph.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});

  mocks.findUnique.mockResolvedValue(workflowRow);
  mocks.createRun.mockResolvedValue({ id: "run-1" });
  mocks.updateRun.mockResolvedValue({});
  mocks.runGraph.mockResolvedValue(graphState({ output: { items: ["a"] } }));
});

describe("executeSubWorkflow", () => {
  it("returns 404 when the workflow does not exist", async () => {
    mocks.findUnique.mockResolvedValue(null);

    const result = await executeSubWorkflow({ workflowId: "missing", input: {} });

    expect(result).toEqual({ success: false, error: "Workflow not found", status: 404 });
    expect(mocks.createRun).not.toHaveBeenCalled();
  });

  it("rejects workflows that are not reusable sub-workflows", async () => {
    mocks.findUnique.mockResolvedValue({ ...workflowRow, type: "workflow" });

    const result = await executeSubWorkflow({ workflowId: "wf-1", input: {} });

    expect(result).toEqual({
      success: false,
      error: "Workflow is not a reusable sub-workflow",
      status: 400,
    });
    expect(mocks.createRun).not.toHaveBeenCalled();
  });

  it("rejects workflows without nodes or without a root", async () => {
    mocks.findUnique.mockResolvedValueOnce({ ...workflowRow, nodes: "[]" });
    const empty = await executeSubWorkflow({ workflowId: "wf-1", input: {} });
    expect(empty).toEqual({ success: false, error: "Workflow has no nodes", status: 400 });

    mocks.findUnique.mockResolvedValueOnce({
      ...workflowRow,
      nodes: JSON.stringify([inputNode, returnNode]),
      edges: JSON.stringify([
        { id: "e1", source: "input", target: "return" },
        { id: "e2", source: "return", target: "input" },
      ]),
    });
    const cyclic = await executeSubWorkflow({ workflowId: "wf-1", input: {} });
    expect(cyclic).toEqual({ success: false, error: "No root nodes found", status: 400 });
    expect(mocks.createRun).not.toHaveBeenCalled();
  });

  it("injects input, records a subWorkflow run and returns the Return node output", async () => {
    const state = graphState({ output: { items: ["a"] } });
    mocks.runGraph.mockResolvedValue(state);

    const result = await executeSubWorkflow({
      workflowId: "wf-1",
      input: { loop: { item: "https://feed.test/rss" } },
    });

    expect(result).toEqual({
      success: true,
      output: { items: ["a"] },
      debugLogs: successStepResults,
      runId: "run-1",
      status: 200,
    });
    expect(mocks.createRun).toHaveBeenCalledWith({
      data: {
        workflowId: "wf-1",
        source: "subWorkflow",
        triggerPayload: { loop: { item: "https://feed.test/rss" } },
      },
    });

    const graphArgs = mocks.runGraph.mock.calls[0][0];
    expect(graphArgs.runId).toBe("run-1");
    expect(graphArgs.variables).toEqual({ env: "prod" });
    expect(graphArgs.nodes[0].data.metadata.input_1).toBe('{"item":"https://feed.test/rss"}');
    expect(mocks.updateRun).toHaveBeenCalledWith({
      where: { id: "run-1" },
      data: { status: "success", finishedAt: expect.any(String), error: null },
    });
  });

  it("falls back to the last node result when there is no Return node", async () => {
    mocks.findUnique.mockResolvedValue({
      ...workflowRow,
      nodes: JSON.stringify([inputNode]),
      edges: "[]",
    });
    mocks.runGraph.mockResolvedValue(graphState({ lastResult: { fallback: true } }));

    const result = await executeSubWorkflow({ workflowId: "wf-1", input: {} });

    expect(result.success).toBe(true);
    expect(result.output).toEqual({ fallback: true });
  });

  it("records a failed child run and surfaces the failed node message", async () => {
    const debugLogs = [
      {
        nodeId: "slack",
        title: "Send Slack Message",
        success: false,
        logs: [{ type: "error", message: "channel_not_found", timestamp: "" }],
      },
      { nodeId: "input", title: "Input", success: true, logs: [] },
    ];
    mocks.runGraph.mockResolvedValue(graphState({ stepResults: debugLogs }));

    const result = await executeSubWorkflow({ workflowId: "wf-1", input: {} });

    expect(result).toMatchObject({
      success: false,
      error: "Send Slack Message: channel_not_found",
      debugLogs,
      runId: "run-1",
      status: 200,
    });
    expect(result).not.toHaveProperty("output");
    expect(mocks.updateRun).toHaveBeenCalledWith({
      where: { id: "run-1" },
      data: { status: "error", finishedAt: expect.any(String), error: "One or more nodes failed" },
    });
  });

  it("uses the failed node title when it has no error log", async () => {
    mocks.runGraph.mockResolvedValue(
      graphState({
        stepResults: [{ nodeId: "slack", title: "Send Slack Message", success: false, logs: [] }],
      }),
    );

    const result = await executeSubWorkflow({ workflowId: "wf-1", input: {} });

    expect(result.error).toBe("Send Slack Message");
  });

  it("catches unexpected execution errors as a 500 result", async () => {
    mocks.runGraph.mockRejectedValue(new Error("database exploded"));

    const result = await executeSubWorkflow({ workflowId: "wf-1", input: {} });

    expect(result).toEqual({ success: false, error: "database exploded", status: 500 });
  });
});

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { handleCallWorkflow } from "./call-workflow";

const mocks = vi.hoisted(() => ({ executeSubWorkflow: vi.fn() }));

vi.mock("@/lib/workflows/execute-sub-workflow", () => ({
  executeSubWorkflow: mocks.executeSubWorkflow,
}));

function mockExecuteSubWorkflow(response: unknown) {
  mocks.executeSubWorkflow.mockResolvedValue(response);
  return mocks.executeSubWorkflow;
}

function okResponse(output: unknown) {
  return { success: true, status: 200, output, runId: "run-1", debugLogs: [] };
}

beforeEach(() => {
  mocks.executeSubWorkflow.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("handleCallWorkflow", () => {
  it("fails when no target workflow is configured", async () => {
    const result = await handleCallWorkflow({});

    expect(result.success).toBe(false);
    expect(result.message).toContain("No workflow selected");
    expect(mocks.executeSubWorkflow).not.toHaveBeenCalled();
  });

  it("parses a valid JSON input and forwards it as-is in-process", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    mockExecuteSubWorkflow(okResponse({ ok: true }));

    const result = await handleCallWorkflow({
      workflowId: "wf-sub",
      input: '{"message":"hi","count":2}',
    });

    expect(result.success).toBe(true);
    expect(result.logs).toEqual([]);
    expect(mocks.executeSubWorkflow).toHaveBeenCalledWith({
      workflowId: "wf-sub",
      input: { message: "hi", count: 2 },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("warns and passes the raw text as `data` when the input is not JSON", async () => {
    mockExecuteSubWorkflow(okResponse(null));
    const raw = '{\nmessage: "No vulnerabilities found"}}\n}';

    const result = await handleCallWorkflow({ workflowId: "wf-sub", input: raw });

    expect(result.success).toBe(true);
    expect(result.logs).toHaveLength(1);
    expect(result.logs?.[0]).toMatchObject({ type: "warning" });
    expect(result.logs?.[0].message).toMatch(/not valid JSON/i);
    expect(mocks.executeSubWorkflow).toHaveBeenCalledWith({
      workflowId: "wf-sub",
      input: { data: raw },
    });
  });

  it("keeps the warning when the sub-workflow cannot be loaded", async () => {
    mockExecuteSubWorkflow({ success: false, status: 404, error: "Workflow not found" });

    const result = await handleCallWorkflow({
      workflowId: "wf-sub",
      input: "not json at all",
    });

    expect(result.success).toBe(false);
    expect(result.message).toContain("Workflow not found");
    expect(result.logs).toHaveLength(1);
    expect(result.logs?.[0]).toMatchObject({ type: "warning" });
  });

  it("returns the sub-workflow output", async () => {
    mockExecuteSubWorkflow(okResponse({ message: "done" }));

    const result = await handleCallWorkflow({ workflowId: "wf-sub", input: "{}" });

    expect(result.data).toEqual({ message: "done" });
  });
});

describe("handleCallWorkflow failure propagation", () => {
  it("fails the node when the child reports a failed run", async () => {
    mockExecuteSubWorkflow({
      success: false,
      status: 200,
      error: "Send Slack Message: channel_not_found",
      runId: "run-9",
      debugLogs: [],
    });

    const result = await handleCallWorkflow({ workflowId: "wf-sub", input: "{}" });

    expect(result.success).toBe(false);
    expect(result.message).toContain("channel_not_found");
    expect(result.logs?.at(-1)?.message).toContain("run-9");
  });
});

describe("handleCallWorkflow unsafe ids", () => {
  it("warns when an input id is a bare large number", async () => {
    mockExecuteSubWorkflow(okResponse(null));

    const result = await handleCallWorkflow({
      workflowId: "wf-sub",
      input: '{"discordChannelId": 1566642396014448660}',
    });

    expect(result.logs?.[0]?.message).toMatch(/quote ids as strings/i);
  });
});

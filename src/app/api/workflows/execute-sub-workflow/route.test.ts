import { describe, it, expect, vi, beforeEach } from "vitest";
import { POST } from "./route";

const mocks = vi.hoisted(() => ({ executeSubWorkflow: vi.fn() }));

vi.mock("@/lib/workflows/execute-sub-workflow", () => ({
  executeSubWorkflow: mocks.executeSubWorkflow,
}));

function post(body: string): Promise<Response> {
  return POST(
    new Request("http://localhost/api/workflows/execute-sub-workflow", {
      method: "POST",
      body,
    }),
  );
}

const successResult = {
  success: true,
  output: { ok: true },
  debugLogs: [],
  runId: "run-1",
  status: 200,
};

beforeEach(() => {
  mocks.executeSubWorkflow.mockReset();
  mocks.executeSubWorkflow.mockResolvedValue(successResult);
});

describe("POST /api/workflows/execute-sub-workflow", () => {
  it("rejects malformed JSON", async () => {
    const response = await post("{");
    expect(response.status).toBe(400);
    expect(mocks.executeSubWorkflow).not.toHaveBeenCalled();
  });

  it("rejects a missing workflowId", async () => {
    const response = await post(JSON.stringify({ input: {} }));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toContain("workflowId");
    expect(mocks.executeSubWorkflow).not.toHaveBeenCalled();
  });

  it("rejects a wrong input type", async () => {
    const response = await post(JSON.stringify({ workflowId: "wf-1", input: "nope" }));
    expect(response.status).toBe(400);
    expect(mocks.executeSubWorkflow).not.toHaveBeenCalled();
  });

  it("runs a valid payload through the shared executor", async () => {
    const response = await post(JSON.stringify({ workflowId: "wf-1", input: { id: 1 } }));

    expect(response.status).toBe(200);
    expect(mocks.executeSubWorkflow).toHaveBeenCalledWith({
      workflowId: "wf-1",
      input: { id: 1 },
    });
    expect(await response.json()).toEqual({
      success: true,
      output: { ok: true },
      debugLogs: [],
      runId: "run-1",
    });
  });

  it("maps validation failures to their HTTP status", async () => {
    mocks.executeSubWorkflow.mockResolvedValue({
      success: false,
      status: 404,
      error: "Workflow not found",
    });

    const response = await post(JSON.stringify({ workflowId: "missing" }));

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "Workflow not found" });
  });
});

describe("sub-workflow failure propagation", () => {
  it("returns success:false with the failed node message", async () => {
    const debugLogs = [
      {
        nodeId: "slack",
        title: "Send Slack Message",
        success: false,
        logs: [{ type: "error", message: "channel_not_found", timestamp: "" }],
      },
      { nodeId: "return", title: "Return", success: true, logs: [] },
    ];
    mocks.executeSubWorkflow.mockResolvedValue({
      success: false,
      error: "Send Slack Message: channel_not_found",
      debugLogs,
      runId: "run-1",
      status: 200,
    });

    const response = await post(JSON.stringify({ workflowId: "wf-1", input: {} }));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(false);
    expect(body.error).toContain("Send Slack Message: channel_not_found");
    expect(body).not.toHaveProperty("output");
  });
});

import { resolveTemplates } from "@/lib/workflow-context";
import { NodeHandlerResult, type LogEntry } from "./types";

export async function handleCallWorkflow(
  meta: Record<string, string>,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ancestorChain?: any,
): Promise<NodeHandlerResult> {
  const workflowId = resolveTemplates(meta.workflowId || "", ancestorChain);
  if (!workflowId) {
    return {
      success: false,
      message: "No workflow selected. Configure a target workflow in node settings.",
    };
  }

  const inputRaw = resolveTemplates(meta.input || "{}", ancestorChain);
  const logs: LogEntry[] = [];
  let inputData: Record<string, unknown>;

  if (/:\s*-?\d{16,}/.test(inputRaw)) {
    logs.push({
      type: "warning",
      message:
        "A numeric id in the input is too large for JSON and loses precision. Quote ids as strings, e.g. \"discordChannelId\": \"1566642396014448660\".",
      timestamp: new Date().toISOString(),
    });
  }

  try {
    inputData = JSON.parse(inputRaw);
  } catch {
    // Falling back silently made a malformed input look like a successful call
    // that forwarded the whole blob as a single string.
    inputData = { data: inputRaw };
    logs.push({
      type: "warning",
      message:
        "Input is not valid JSON, so it was sent to the sub-workflow as `data`. Quote keys and string values to send an object.",
      timestamp: new Date().toISOString(),
    });
  }

  // Lazy import breaks the handler -> executor -> run-graph -> execute-node cycle.
  const { executeSubWorkflow } = await import("@/lib/workflows/execute-sub-workflow");
  const result = await executeSubWorkflow({ workflowId, input: inputData });

  if (!result.success) {
    const message = `Sub-workflow failed: ${result.error || "unknown error"}`;
    if (result.runId) {
      logs.push({
        type: "error",
        message: `${message} (run ${result.runId})`,
        timestamp: new Date().toISOString(),
      });
    }
    return { success: false, message, logs };
  }

  return {
    success: true,
    message: `Called workflow "${workflowId}" successfully`,
    data: result.output ?? null,
    logs,
  };
}

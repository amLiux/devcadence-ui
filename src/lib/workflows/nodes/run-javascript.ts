import {
  evaluateCode,
  resolveExpressionInput,
  wrapTransformOutput,
  type ContextStep,
} from "@/lib/workflow-context";
import type { NodeHandlerResult } from "./types";

/** Handles Run JavaScript nodes — executes a JS function body against the parent output. */
export async function handleRunJavaScript(
  meta: Record<string, string>,
  ancestorChain: ContextStep | undefined,
): Promise<NodeHandlerResult> {
  const code = meta.code || "";
  if (!code.trim()) {
    return { success: false, message: "No code configured" };
  }
  try {
    const input = resolveExpressionInput(meta, ancestorChain);
    const result = evaluateCode(code, input);
    if (result === undefined) {
      return { success: false, message: "Code did not return a value" };
    }
    return {
      success: true,
      message: "Code executed successfully",
      data: wrapTransformOutput(meta.outputName, result),
    };
  } catch (err) {
    return {
      success: false,
      message: `Code error: ${err instanceof Error ? err.message : "invalid code"}`,
    };
  }
}

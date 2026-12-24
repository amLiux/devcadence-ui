import { prisma } from "@/lib/db";
import { findRoots, type NodeOutput } from "@/lib/workflow-context";
import { runGraph } from "./run-graph";
import { sanitize } from "./sanitize";
import { injectInput } from "./inject-input";
import { parseWorkflowVariables } from "./variables";
import type { EditorNode, EditorEdge, NodeDebugLog } from "@/lib/types";

export interface SubWorkflowRunResult {
  debugLogs: NodeDebugLog[];
  context: Record<string, NodeOutput>;
  lastResult: unknown;
}

export async function runSubWorkflow({
  nodes,
  edges,
  runId,
  variables = {},
}: {
  nodes: EditorNode[];
  edges: EditorEdge[];
  runId: string;
  variables?: Record<string, string>;
}): Promise<SubWorkflowRunResult> {
  const state = await runGraph({ nodes, edges, runId, variables });

  return {
    debugLogs: state.stepResults,
    context: Object.fromEntries(state.nodeOutputs),
    lastResult: state.lastResult,
  };
}

export interface ExecuteSubWorkflowResult {
  success: boolean;
  output?: unknown;
  error?: string;
  runId?: string;
  debugLogs?: NodeDebugLog[];
  /** HTTP status for the API route. Node callers only inspect success/error. */
  status: number;
}

function returnOutput(
  nodes: EditorNode[],
  context: Record<string, NodeOutput>,
  fallback: unknown,
): unknown {
  const returnNode = nodes.find((node) => node.data.title === "Return");
  const returnContext = returnNode ? context[returnNode.id] : undefined;
  return returnContext?.data ? returnContext.data : fallback;
}

function childFailureMessage(debugLogs: NodeDebugLog[]): string {
  const failed = debugLogs.filter((log) => !log.success);
  return (
    failed
      .map((log) => {
        const detail = log.logs.find((entry) => entry.type === "error")?.message;
        return detail ? `${log.title}: ${detail}` : log.title;
      })
      .join("; ") || "One or more nodes failed"
  );
}

function validationFailure(error: string, status: number): ExecuteSubWorkflowResult {
  return { success: false, error, status };
}

/**
 * Loads a reusable sub-workflow, runs it in-process against the current
 * request/worker context and records its own WorkflowRun. Used by both the
 * HTTP route and node handlers (Call Workflow, For Each) so internal calls
 * never depend on the caller's session cookie or a loopback HTTP request.
 */
export async function executeSubWorkflow({
  workflowId,
  input,
}: {
  workflowId: string;
  input: Record<string, unknown>;
}): Promise<ExecuteSubWorkflowResult> {
  try {
    const workflow = await prisma.workflow.findUnique({ where: { id: workflowId } });
    if (!workflow) return validationFailure("Workflow not found", 404);
    if (workflow.type !== "sub-workflow") {
      return validationFailure("Workflow is not a reusable sub-workflow", 400);
    }

    const nodes: EditorNode[] = workflow.nodes ? JSON.parse(workflow.nodes) : [];
    const edges: EditorEdge[] = workflow.edges ? JSON.parse(workflow.edges) : [];
    if (nodes.length === 0) return validationFailure("Workflow has no nodes", 400);
    if (findRoots(nodes, edges).length === 0) {
      return validationFailure("No root nodes found", 400);
    }

    injectInput(nodes, input);

    const run = await prisma.workflowRun.create({
      data: {
        workflowId,
        source: "subWorkflow",
        triggerPayload: sanitize(input).sanitized,
      },
    });

    const result = await runSubWorkflow({
      nodes,
      edges,
      runId: run.id,
      variables: parseWorkflowVariables(workflow.variables),
    });
    const allPassed = result.debugLogs.every((log) => log.success);

    await prisma.workflowRun.update({
      where: { id: run.id },
      data: {
        status: allPassed ? "success" : "error",
        finishedAt: new Date().toISOString(),
        error: allPassed ? null : "One or more nodes failed",
      },
    });

    if (!allPassed) {
      return {
        success: false,
        error: childFailureMessage(result.debugLogs),
        debugLogs: result.debugLogs,
        runId: run.id,
        status: 200,
      };
    }

    return {
      success: true,
      output: returnOutput(nodes, result.context, result.lastResult),
      debugLogs: result.debugLogs,
      runId: run.id,
      status: 200,
    };
  } catch (error) {
    console.error("Sub-workflow execution error:", error);
    return validationFailure(
      error instanceof Error ? error.message : "Execution failed",
      500,
    );
  }
}

import { NextResponse } from "next/server";
import { z } from "zod";
import { readJsonBody } from "@/lib/api/body";
import { executeSubWorkflow } from "@/lib/workflows/execute-sub-workflow";

const executeSubWorkflowSchema = z.object({
  workflowId: z.string().min(1, "workflowId is required"),
  input: z.record(z.string(), z.unknown()).default({}),
});

export async function POST(req: Request) {
  const parsed = await readJsonBody(req, executeSubWorkflowSchema);
  if (!parsed.ok) return parsed.response;

  const result = await executeSubWorkflow(parsed.data);
  if (!result.runId) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json({
    success: result.success,
    ...(result.success ? { output: result.output } : { error: result.error }),
    debugLogs: result.debugLogs,
    runId: result.runId,
  });
}

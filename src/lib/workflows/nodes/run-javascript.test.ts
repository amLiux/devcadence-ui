import { describe, it, expect } from "vitest";
import { handleRunJavaScript } from "./run-javascript";
import type { ContextStep } from "@/lib/workflow-context";

function chain(output: unknown, outputName?: string): ContextStep {
  return {
    name: "For Each",
    outputName,
    output,
    success: true,
    error: null,
  };
}

describe("handleRunJavaScript", () => {
  it("fails when no code is configured", async () => {
    expect(await handleRunJavaScript({}, undefined)).toEqual({
      success: false,
      message: "No code configured",
    });
    expect(await handleRunJavaScript({ code: "   \n " }, undefined)).toEqual({
      success: false,
      message: "No code configured",
    });
  });

  it("executes multi-statement code against the parent output", async () => {
    const code = `
      const recent = previousStep.items.filter((item) => item.keep);
      return recent.map((item) => item.title);
    `;

    const result = await handleRunJavaScript(
      { code },
      chain({ items: [{ title: "A", keep: true }, { title: "B", keep: false }] }),
    );

    expect(result).toEqual({
      success: true,
      message: "Code executed successfully",
      data: ["A"],
    });
  });

  it("exposes named ancestor outputs as top-level variables", async () => {
    const result = await handleRunJavaScript(
      { code: "return total + 1;" },
      chain({ total: 10 }, "total"),
    );

    expect(result.success).toBe(true);
    expect(result.data).toBe(11);
  });

  it("allows local variables to shadow named ancestor outputs", async () => {
    const result = await handleRunJavaScript(
      { code: "const total = 4;\nreturn total;" },
      chain({ total: 10 }, "total"),
    );

    expect(result.success).toBe(true);
    expect(result.data).toBe(4);
  });

  it("wraps the result when an output name is set", async () => {
    const result = await handleRunJavaScript(
      { code: "return previousStep.count * 2;", outputName: "doubled" },
      chain({ count: 21 }),
    );

    expect(result.data).toEqual({ doubled: 42 });
  });

  it("fails when the script does not return a value", async () => {
    const result = await handleRunJavaScript(
      { code: "const x = previousStep.count + 1;" },
      chain({ count: 1 }),
    );

    expect(result).toEqual({ success: false, message: "Code did not return a value" });
  });

  it("returns a failure result on syntax or runtime errors", async () => {
    const syntax = await handleRunJavaScript({ code: "return (" }, chain({}));
    expect(syntax.success).toBe(false);
    expect(syntax.message).toMatch(/^Code error:/);

    const runtime = await handleRunJavaScript(
      { code: "return previousStep.missing.value;" },
      chain({}),
    );
    expect(runtime.success).toBe(false);
    expect(runtime.message).toMatch(/^Code error:/);
  });

  it("falls back to the configured body when there is no ancestor chain", async () => {
    const result = await handleRunJavaScript(
      { code: "return previousStep.a + previousStep.b;", body: '{"a":2,"b":3}' },
      undefined,
    );

    expect(result.data).toBe(5);
  });
});

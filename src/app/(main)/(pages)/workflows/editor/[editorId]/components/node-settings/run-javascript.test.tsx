import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { RunJavaScriptSettings } from "./run-javascript";

function renderSettings(meta: Record<string, string>) {
  const handleChange = vi.fn();
  render(
    <RunJavaScriptSettings
      meta={meta}
      handleChange={handleChange}
      parentOutput={null}
      hasParentEdge={false}
    />,
  );
  return { handleChange };
}

describe("RunJavaScriptSettings", () => {
  it("renders the code in a labelled textarea editor", () => {
    renderSettings({ code: "return previousStep.items;" });

    const editor = screen.getByLabelText("Code");
    expect(editor.tagName).toBe("TEXTAREA");
    expect(editor).toHaveValue("return previousStep.items;");
  });

  it("updates the code metadata when editing", () => {
    const { handleChange } = renderSettings({ code: "return 1;" });

    fireEvent.change(screen.getByLabelText("Code"), {
      target: { value: "return 2;" },
    });

    expect(handleChange).toHaveBeenCalledWith("code", "return 2;");
  });

  it("updates the output name and sample input", () => {
    const { handleChange } = renderSettings({});

    fireEvent.change(screen.getByPlaceholderText("e.g., cleaned"), {
      target: { value: "candidates" },
    });
    expect(handleChange).toHaveBeenCalledWith("outputName", "candidates");

    const sampleInput = screen.getByPlaceholderText(/Example/);
    fireEvent.change(sampleInput, { target: { value: '{"items":[]}' } });
    expect(handleChange).toHaveBeenCalledWith("body", '{"items":[]}');
  });
});

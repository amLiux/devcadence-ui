import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { JavascriptEditor } from "./javascript-editor";

describe("JavascriptEditor component", () => {
  it("renders a labelled textarea with the code value", () => {
    render(
      <>
        <label htmlFor="code-id">Code</label>
        <JavascriptEditor id="code-id" value="return 1;" onChange={vi.fn()} />
      </>,
    );

    const textarea = screen.getByLabelText("Code");
    expect(textarea.tagName).toBe("TEXTAREA");
    expect(textarea).toHaveValue("return 1;");
  });

  it("calls onChange when typing", async () => {
    const handleChange = vi.fn();
    render(<JavascriptEditor value="" onChange={handleChange} placeholder="Write code" />);

    await userEvent.type(screen.getByPlaceholderText("Write code"), "return 2;");

    expect(handleChange).toHaveBeenCalled();
  });

  it("displays an error and highlights the border", () => {
    render(
      <JavascriptEditor value="return (" onChange={vi.fn()} error="Syntax error in code" />,
    );

    expect(screen.getByText("Syntax error in code")).toBeInTheDocument();
    const wrapper = screen.getByText("Syntax error in code").previousElementSibling;
    expect(wrapper?.className).toContain("border-red-500");
  });
});

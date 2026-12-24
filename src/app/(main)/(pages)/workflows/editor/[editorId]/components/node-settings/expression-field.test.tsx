import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ExpressionField } from "./expression-field";
import { TransformDataSettings } from "./expression-nodes/transform-data";
import { ConditionalSettings } from "./expression-nodes/conditional";

describe("ExpressionField", () => {
  it("renders a textarea that preserves newlines", () => {
    const value = '[\n  "https://a.test/rss",\n  "https://b.test/rss"\n]';
    const onChange = vi.fn();

    render(<ExpressionField label="Expression" value={value} onChange={onChange} />);

    const field = screen.getByLabelText("Expression");
    expect(field.tagName).toBe("TEXTAREA");
    expect(field).toHaveValue(value);

    fireEvent.change(field, { target: { value: "previousStep.items" } });
    expect(onChange).toHaveBeenCalledWith("previousStep.items");
  });

  it("is used by Transform Data for multi-line expressions", () => {
    render(
      <TransformDataSettings
        meta={{ expression: '[\n  "https://a.test/rss"\n]' }}
        handleChange={vi.fn()}
        parentOutput={null}
        hasParentEdge={false}
      />,
    );

    expect(screen.getByLabelText("Expression").tagName).toBe("TEXTAREA");
  });

  it("is used by Conditional for conditions", () => {
    render(
      <ConditionalSettings
        meta={{ expression: "previousStep.status >= 400" }}
        handleChange={vi.fn()}
        parentOutput={null}
        hasParentEdge={false}
      />,
    );

    expect(screen.getByLabelText("Condition").tagName).toBe("TEXTAREA");
  });
});

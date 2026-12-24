"use client";

import { useId } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { JsonField } from "@/components/composed/json-field";
import { JavascriptEditor } from "@/components/ui/javascript-editor";
import type { NodeSettingsProps } from "./types";
import { InheritedDataPanel, InheritedDataPanelDisabled } from "./expression-nodes";

const PLACEHOLDER = `// previousStep is the parent node's output
const items = previousStep.items ?? [];
return items.filter((item) => item.link);`;

export function RunJavaScriptSettings({
  meta,
  handleChange,
  parentOutput,
  hasParentEdge,
}: NodeSettingsProps & { parentOutput?: unknown; hasParentEdge?: boolean }) {
  const editorId = useId();

  return (
    <div className="space-y-3">
      {hasParentEdge &&
        (parentOutput ? (
          <InheritedDataPanel output={parentOutput} />
        ) : (
          <InheritedDataPanelDisabled />
        ))}

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <Label htmlFor={editorId} className="text-xs">
            Code
          </Label>
          <span className="text-[10px] font-mono text-muted-foreground">JavaScript</span>
        </div>
        <JavascriptEditor
          id={editorId}
          value={meta.code || ""}
          onChange={(value) => handleChange("code", value)}
          placeholder={PLACEHOLDER}
          minHeight={200}
          maxHeight={360}
        />
      </div>
      <p className="text-[10px] text-muted-foreground">
        Escribí un cuerpo de función en JavaScript. Accedé al output del nodo padre con{" "}
        <code className="bg-muted px-1 rounded">previousStep</code> o por el nombre de outputs
        anteriores, y devolvé el resultado con{" "}
        <code className="bg-muted px-1 rounded">return</code>.
      </p>

      <div className="space-y-1.5">
        <Label className="text-xs">Output Name (optional)</Label>
        <Input
          className="h-8 text-xs"
          placeholder="e.g., cleaned"
          value={meta.outputName || ""}
          onChange={(event) => handleChange("outputName", event.target.value)}
        />
      </div>
      <p className="text-[10px] text-muted-foreground">
        Name this output to reference it directly in downstream nodes. If you name it{" "}
        <code className="bg-muted px-1 rounded">cleaned</code>, downstream nodes can use{" "}
        <code className="bg-muted px-1 rounded">cleaned</code> or{" "}
        <code className="bg-muted px-1 rounded">previousStep.cleaned</code>.
      </p>

      <JsonField
        label="Sample Input (JSON, for standalone test)"
        value={meta.body || ""}
        onChange={(value) => handleChange("body", value)}
        placeholder='{"items": [{"title": "Example", "link": "https://example.com"}]}'
        minHeight={60}
      />
    </div>
  );
}

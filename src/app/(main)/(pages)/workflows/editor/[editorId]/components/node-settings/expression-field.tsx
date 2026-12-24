"use client";

import { useId, type ReactNode } from "react";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

/**
 * Multi-line, auto-growing field for JavaScript expressions.
 *
 * Plain single-line inputs strip newlines on paste and hide long arrays behind
 * horizontal scrolling; the textarea preserves formatting and grows with the
 * expression up to a scrollable limit.
 */
export function ExpressionField({
  label,
  value,
  onChange,
  placeholder,
  hint,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  hint?: ReactNode;
}) {
  const id = useId();

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs">
        {label}
      </Label>
      <Textarea
        id={id}
        className="min-h-9 max-h-60 resize-y overflow-y-auto text-xs font-mono leading-relaxed"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        autoCorrect="off"
      />
      {hint && <p className="text-[10px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

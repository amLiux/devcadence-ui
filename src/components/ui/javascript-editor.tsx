"use client";

import React, { useEffect, useState } from "react";
import Editor from "react-simple-code-editor";
import Prism from "prismjs";
import "prismjs/components/prism-javascript";
import "prismjs/themes/prism.css";
import "./code-editor.css";

interface JavascriptEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  minHeight?: number;
  maxHeight?: number;
  error?: string | null;
  id?: string;
}

export function JavascriptEditor({
  value,
  onChange,
  placeholder,
  minHeight = 180,
  maxHeight = 360,
  error,
  id,
}: JavascriptEditorProps) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- hydration guard for client-only Prism highlight
    setMounted(true);
  }, []);

  const highlight = (code: string) => {
    if (!mounted) return code;
    return Prism.highlight(code, Prism.languages.javascript, "javascript");
  };

  return (
    <div className="space-y-1">
      <div
        className={`code-editor-wrapper rounded-md border bg-muted/30 font-mono text-xs overflow-auto ${error ? "border-red-500" : "border-input"}`}
        style={{ minHeight, maxHeight }}
      >
        <Editor
          value={value}
          onValueChange={onChange}
          highlight={highlight}
          padding={12}
          className="font-mono text-xs"
          textareaId={id}
          textareaClassName="focus:outline-none"
          placeholder={placeholder}
          style={{
            fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
            minHeight,
          }}
        />
      </div>
      {error && <p className="text-[10px] text-red-500">{error}</p>}
    </div>
  );
}

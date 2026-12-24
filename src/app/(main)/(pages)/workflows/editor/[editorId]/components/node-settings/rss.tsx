"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TextAreaField } from "@/components/composed/text-area-field";
import { DEFAULT_MAX_ITEMS, HARD_MAX_ITEMS } from "@/lib/rss/limits";
import { Rss } from "lucide-react";
import type { NodeSettingsProps } from "./types";

export function FetchRssFeedSettings({ meta, handleChange }: NodeSettingsProps) {
  const urls = meta.urls || "";

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-xs font-medium text-foreground">
        <Rss className="h-3.5 w-3.5" />
        <span>Fetch RSS Feed</span>
      </div>
      <TextAreaField
        label="Feed URLs"
        value={urls}
        onChange={(value) => handleChange("urls", value)}
        placeholder={"https://example.com/feed.xml\nhttps://news.ycombinator.com/rss"}
        hint="One RSS or Atom URL per line. Supports {{templates}}. Feeds are merged, sorted newest first and deduplicated by link."
        mono
      />
      <div className="space-y-1.5">
        <Label htmlFor="rss-max-items" className="text-xs">
          Max Items
          <span className="ml-1 text-[10px] text-muted-foreground">(optional)</span>
        </Label>
        <Input
          id="rss-max-items"
          type="number"
          min={1}
          max={HARD_MAX_ITEMS}
          step={1}
          className="h-8 text-xs"
          placeholder={String(DEFAULT_MAX_ITEMS)}
          value={meta.maxItems || ""}
          onChange={(event) => handleChange("maxItems", event.target.value)}
        />
        <p className="text-[10px] text-muted-foreground">
          1–{HARD_MAX_ITEMS}. Default {DEFAULT_MAX_ITEMS}. Applied after merging and deduplicating.
        </p>
      </div>
    </div>
  );
}

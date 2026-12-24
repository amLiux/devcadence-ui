import {
  DEFAULT_MAX_ITEMS,
  HARD_MAX_ITEMS,
  REQUEST_TIMEOUT_MS,
  parseFeed,
  sortAndDedupe,
  type FeedItem,
} from "@/lib/rss";
import { resolveTemplates, type ContextStep } from "@/lib/workflow-context";
import type { LogEntry, NodeHandlerResult } from "./types";

interface FeedResult {
  url: string;
  ok: boolean;
  itemCount: number;
  source?: string;
  error?: string;
  items: FeedItem[];
}

function resolveUrls(meta: Record<string, string>, ancestorChain?: ContextStep): string[] {
  const raw = resolveTemplates(meta.urls || meta.url || "", ancestorChain);
  const unique = new Set<string>();
  for (const line of raw.split(/\r?\n/)) {
    const url = line.trim();
    if (url) unique.add(url);
  }
  return [...unique];
}

function resolveMaxItems(raw: string | undefined): number {
  const parsed = Number.parseInt(raw ?? "", 10);
  if (!Number.isFinite(parsed)) return DEFAULT_MAX_ITEMS;
  return Math.min(HARD_MAX_ITEMS, Math.max(1, parsed));
}

function feedErrorMessage(error: unknown): string {
  if (!(error instanceof Error)) return "Request failed";
  if (error.name === "AbortError") return `Timed out after ${REQUEST_TIMEOUT_MS}ms`;
  return error.message || "Request failed";
}

async function fetchFeed(url: string): Promise<FeedResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        accept: "application/rss+xml, application/atom+xml, application/xml, text/xml, */*",
      },
    });
    if (!res.ok) {
      return { url, ok: false, itemCount: 0, items: [], error: `HTTP ${res.status}` };
    }
    const parsed = parseFeed(await res.text(), url);
    return {
      url,
      ok: true,
      itemCount: parsed.items.length,
      source: parsed.source,
      items: parsed.items,
    };
  } catch (error) {
    return { url, ok: false, itemCount: 0, items: [], error: feedErrorMessage(error) };
  } finally {
    clearTimeout(timer);
  }
}

function feedStatus(result: FeedResult) {
  return {
    url: result.url,
    ok: result.ok,
    itemCount: result.itemCount,
    ...(result.source ? { source: result.source } : {}),
    ...(result.error ? { error: result.error } : {}),
  };
}

function collectWarnings(results: FeedResult[], logs: LogEntry[]): string[] {
  const warnings: string[] = [];
  for (const result of results) {
    if (result.ok) continue;
    const error = result.error ?? "Request failed";
    warnings.push(`${result.url}: ${error}`);
    logs.push({
      type: "warning",
      message: `Feed failed: ${result.url} (${error})`,
      timestamp: new Date().toISOString(),
    });
  }
  return warnings;
}

/**
 * Handles Fetch RSS Feed nodes.
 *
 * Every feed is fetched in parallel with its own timeout. Failed feeds are
 * reported as warnings and only fail the whole node when no feed succeeds.
 */
export async function handleFetchRssFeed(
  meta: Record<string, string>,
  ancestorChain?: ContextStep,
): Promise<NodeHandlerResult> {
  const urls = resolveUrls(meta, ancestorChain);
  if (urls.length === 0) {
    return { success: false, message: "At least one feed URL is required" };
  }

  const startedAt = new Date().toISOString();
  const maxItems = resolveMaxItems(meta.maxItems);
  const results = await Promise.all(urls.map((url) => fetchFeed(url)));
  const logs: LogEntry[] = [
    { type: "info", message: "Starting Fetch RSS Feed...", timestamp: startedAt },
  ];
  const warnings = collectWarnings(results, logs);
  const okFeeds = results.filter((result) => result.ok);
  const items = sortAndDedupe(okFeeds.flatMap((result) => result.items)).slice(0, maxItems);
  const data = { items, feeds: results.map(feedStatus), warnings };

  if (okFeeds.length === 0) {
    const message = `All ${urls.length} feed${urls.length === 1 ? "" : "s"} failed`;
    const finishedAt = new Date().toISOString();
    logs.push({ type: "error", message, timestamp: finishedAt });
    logs.push({
      type: "info",
      message: `Output: ${JSON.stringify(data, null, 2)}`,
      timestamp: finishedAt,
    });
    return { success: false, message, data, logs };
  }

  const failed = warnings.length
    ? ` (${warnings.length} feed${warnings.length === 1 ? "" : "s"} failed)`
    : "";
  const message = `Fetched ${items.length} items from ${okFeeds.length}/${urls.length} feeds${failed}`;
  const finishedAt = new Date().toISOString();
  logs.push({ type: "success", message, timestamp: finishedAt });
  logs.push({
    type: "info",
    message: `Output: ${JSON.stringify(data, null, 2)}`,
    timestamp: finishedAt,
  });
  return { success: true, message, data, logs };
}

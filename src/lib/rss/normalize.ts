import type { FeedItem } from "./types";

const TRACKING_PARAM =
  /^(utm_.*|fbclid|gclid|igshid|mc_cid|mc_eid|ref_src|ref_url|_hsenc|_hsmi|vero_id|yclid|msclkid)$/i;

/** Canonical link used to detect the same article arriving from multiple feeds. */
export function normalizeLink(link: string): string {
  const raw = link.trim();
  if (!raw) return "";
  try {
    const url = new URL(raw);
    url.hash = "";
    for (const key of [...url.searchParams.keys()]) {
      if (TRACKING_PARAM.test(key)) url.searchParams.delete(key);
    }
    url.searchParams.sort();
    url.pathname = url.pathname.replace(/\/+$/, "") || "/";
    return url.toString();
  } catch {
    return raw;
  }
}

function publishedTime(item: FeedItem): number {
  if (!item.published) return Number.NEGATIVE_INFINITY;
  const time = Date.parse(item.published);
  return Number.isNaN(time) ? Number.NEGATIVE_INFINITY : time;
}

function compareNewestFirst(a: FeedItem, b: FeedItem): number {
  const timeA = publishedTime(a);
  const timeB = publishedTime(b);
  if (timeA === timeB) return 0;
  return timeB > timeA ? 1 : -1;
}

function dedupeKey(item: FeedItem): string {
  return normalizeLink(item.link) || `${item.source}\u0000${item.title}`;
}

/** Drops empty entries, sorts newest first and removes duplicate links across feeds. */
export function sortAndDedupe(items: FeedItem[]): FeedItem[] {
  const sorted = [...items].filter((item) => item.title || item.link).sort(compareNewestFirst);
  const seen = new Set<string>();
  const result: FeedItem[] = [];
  for (const item of sorted) {
    const key = dedupeKey(item);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
}

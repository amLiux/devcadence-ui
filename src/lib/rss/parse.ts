import type { FeedItem, ParsedFeed } from "./types";
import { cleanText, parseAttributes, readBlocks, readOpeningTags, readTag } from "./xml";

function parseDate(raw?: string): string {
  const text = cleanText(raw);
  if (!text) return "";
  const time = Date.parse(text);
  return Number.isNaN(time) ? "" : new Date(time).toISOString();
}

function resolveLink(raw: string | undefined, feedUrl: string): string {
  const value = cleanText(raw);
  if (!value) return "";
  try {
    return new URL(value, feedUrl).toString();
  } catch {
    return value;
  }
}

function feedHost(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

function rssLink(block: string, feedUrl: string): string {
  const direct = cleanText(readTag(block, "link"));
  const guid = cleanText(readTag(block, "guid"));
  const fallback = /^https?:\/\//i.test(guid) ? guid : "";
  return resolveLink(direct || fallback, feedUrl);
}

function rssSummary(block: string): string {
  return cleanText(readTag(block, "description") ?? readTag(block, "encoded"));
}

function parseRssItem(block: string, source: string, feedUrl: string): FeedItem {
  const published = readTag(block, "pubDate") ?? readTag(block, "date");
  return {
    title: cleanText(readTag(block, "title")),
    link: rssLink(block, feedUrl),
    summary: rssSummary(block),
    published: parseDate(published),
    source,
    feedUrl,
  };
}

function atomLink(block: string, feedUrl: string): string {
  const links = readOpeningTags(block, "link")
    .map(parseAttributes)
    .filter((attrs) => attrs.href);
  const alternate = links.find((attrs) => !attrs.rel || attrs.rel.toLowerCase() === "alternate");
  const chosen = alternate ?? links[0];
  if (chosen?.href) return resolveLink(chosen.href, feedUrl);
  return resolveLink(readTag(block, "link"), feedUrl);
}

function parseAtomEntry(block: string, source: string, feedUrl: string): FeedItem {
  const published =
    readTag(block, "published") ?? readTag(block, "updated") ?? readTag(block, "date");
  return {
    title: cleanText(readTag(block, "title")),
    link: atomLink(block, feedUrl),
    summary: cleanText(readTag(block, "summary") ?? readTag(block, "content")),
    published: parseDate(published),
    source,
    feedUrl,
  };
}

function rssSource(xml: string, feedUrl: string): string {
  const channel = readTag(xml, "channel") ?? xml;
  const firstItem = channel.search(/<(?:[\w-]+:)?item\b/i);
  const head = firstItem >= 0 ? channel.slice(0, firstItem) : channel;
  return cleanText(readTag(head, "title")) || feedHost(feedUrl);
}

function atomSource(xml: string, feedUrl: string): string {
  const firstEntry = xml.search(/<(?:[\w-]+:)?entry\b/i);
  const head = firstEntry >= 0 ? xml.slice(0, firstEntry) : xml;
  return cleanText(readTag(head, "title")) || feedHost(feedUrl);
}

function parseEmptyFeed(xml: string, feedUrl: string): ParsedFeed {
  const root = xml.match(/<(?:[\w-]+:)?(rss|feed|RDF)\b/i);
  if (!root) throw new Error("Unrecognized feed format");
  const closing = new RegExp(`<\\/(?:[\\w-]+:)?${root[1]}\\s*>`, "i");
  if (!closing.test(xml)) throw new Error("Malformed feed XML");
  const source =
    root[1].toLowerCase() === "feed" ? atomSource(xml, feedUrl) : rssSource(xml, feedUrl);
  return { source, items: [] };
}

/** Parses RSS 2.0 and Atom feeds into normalized items. Throws on malformed XML. */
export function parseFeed(xml: string, feedUrl: string): ParsedFeed {
  const text = xml.trim();
  if (!text) throw new Error("Empty feed response");

  const rssItems = readBlocks(text, "item");
  if (rssItems.length > 0) {
    const source = rssSource(text, feedUrl);
    return { source, items: rssItems.map((block) => parseRssItem(block, source, feedUrl)) };
  }

  const atomEntries = readBlocks(text, "entry");
  if (atomEntries.length > 0) {
    const source = atomSource(text, feedUrl);
    return { source, items: atomEntries.map((block) => parseAtomEntry(block, source, feedUrl)) };
  }

  return parseEmptyFeed(text, feedUrl);
}

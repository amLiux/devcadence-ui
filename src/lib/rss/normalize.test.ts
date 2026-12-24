import { describe, expect, it } from "vitest";
import { normalizeLink, sortAndDedupe } from "./normalize";
import type { FeedItem } from "./types";

function item(overrides: Partial<FeedItem>): FeedItem {
  return {
    title: "Title",
    link: "https://example.com/a",
    summary: "Summary",
    published: "",
    source: "Source",
    feedUrl: "https://example.com/feed.xml",
    ...overrides,
  };
}

describe("normalizeLink", () => {
  it("strips tracking params, hashes, default ports and trailing slashes and sorts params", () => {
    const normalized = normalizeLink(
      "HTTPS://Example.com:443/Post/?utm_source=rss&b=2&a=1&fbclid=abc#section",
    );

    expect(normalized).toBe("https://example.com/Post?a=1&b=2");
  });

  it("keeps the root path and returns raw input when the link is not a URL", () => {
    expect(normalizeLink("https://example.com/")).toBe("https://example.com/");
    expect(normalizeLink("  not a url  ")).toBe("not a url");
    expect(normalizeLink("")).toBe("");
  });
});

describe("sortAndDedupe", () => {
  it("sorts newest first, keeps undated items last and drops empty entries", () => {
    const result = sortAndDedupe([
      item({ title: "Undated", link: "https://example.com/undated" }),
      item({
        title: "Old",
        link: "https://example.com/old",
        published: "2026-12-14T00:00:00.000Z",
      }),
      item({ title: "", link: "" }),
      item({
        title: "New",
        link: "https://example.com/new",
        published: "2026-12-16T00:00:00.000Z",
      }),
      item({
        title: "Middle",
        link: "https://example.com/mid",
        published: "2026-12-15T00:00:00.000Z",
      }),
    ]);

    expect(result.map((entry) => entry.title)).toEqual(["New", "Middle", "Old", "Undated"]);
  });

  it("removes duplicate links across feeds after normalizing tracking params", () => {
    const result = sortAndDedupe([
      item({
        title: "First feed copy",
        link: "https://example.com/story?utm_source=feed-a",
        published: "2026-12-15T00:00:00.000Z",
      }),
      item({
        title: "Second feed copy",
        link: "https://example.com/story/?utm_medium=feed-b&utm_source=rss",
        published: "2026-12-16T00:00:00.000Z",
        source: "Other",
      }),
    ]);

    expect(result).toHaveLength(1);
    expect(result[0].title).toBe("Second feed copy");
  });
});

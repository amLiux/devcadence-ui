import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handleFetchRssFeed } from "./rss";
import { DEFAULT_MAX_ITEMS, HARD_MAX_ITEMS, REQUEST_TIMEOUT_MS } from "@/lib/rss/limits";

function xmlResponse(body: string, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => "application/rss+xml" },
    text: async () => body,
  } as unknown as Response;
}

function rssFeed(title: string, items: string): string {
  return `<rss version="2.0"><channel><title>${title}</title>${items}</channel></rss>`;
}

function rssItem(title: string, link: string, published: string): string {
  return `<item><title>${title}</title><link>${link}</link><description>Summary ${title}</description><pubDate>${published}</pubDate></item>`;
}

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("handleFetchRssFeed", () => {
  it("fails when no feed URL is configured", async () => {
    const result = await handleFetchRssFeed({}, undefined);

    expect(result).toEqual({ success: false, message: "At least one feed URL is required" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("merges multiple feeds, sorts newest first and deduplicates links across feeds", async () => {
    const feedA = rssFeed(
      "Feed A",
      [
        rssItem("A newest", "https://a.test/story?utm_source=rss", "Mon, 16 Dec 2026 10:00:00 GMT"),
        rssItem("A older", "https://a.test/older", "Sat, 14 Dec 2026 10:00:00 GMT"),
      ].join(""),
    );
    const feedB = rssFeed(
      "Feed B",
      [
        rssItem("B middle", "https://b.test/story", "Sun, 15 Dec 2026 10:00:00 GMT"),
        rssItem(
          "A duplicate",
          "https://a.test/story?utm_medium=email",
          "Fri, 13 Dec 2026 10:00:00 GMT",
        ),
      ].join(""),
    );
    fetchMock.mockImplementation(async (url: string) => {
      if (url === "https://a.test/feed.xml") return xmlResponse(feedA);
      return xmlResponse(feedB);
    });

    const result = await handleFetchRssFeed(
      { urls: "https://a.test/feed.xml\n\n https://b.test/feed.xml " },
      undefined,
    );

    expect(result.success).toBe(true);
    expect(result.message).toBe("Fetched 3 items from 2/2 feeds");
    expect(result.data.items.map((entry: { title: string }) => entry.title)).toEqual([
      "A newest",
      "B middle",
      "A older",
    ]);
    expect(result.data.feeds).toEqual([
      { url: "https://a.test/feed.xml", ok: true, itemCount: 2, source: "Feed A" },
      { url: "https://b.test/feed.xml", ok: true, itemCount: 2, source: "Feed B" },
    ]);
    expect(result.logs).toEqual([
      expect.objectContaining({ type: "info", message: "Starting Fetch RSS Feed..." }),
      expect.objectContaining({ type: "success", message: "Fetched 3 items from 2/2 feeds" }),
      expect.objectContaining({
        type: "info",
        message: `Output: ${JSON.stringify(result.data, null, 2)}`,
      }),
    ]);
  });

  it("returns per-feed warnings without failing when another feed succeeds", async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url === "https://bad.test/feed.xml") return xmlResponse("down", 500);
      if (url === "https://broken.test/feed.xml") return xmlResponse("<not-a-feed>");
      return xmlResponse(
        rssFeed(
          "Good",
          rssItem("Good item", "https://good.test/1", "Mon, 16 Dec 2026 10:00:00 GMT"),
        ),
      );
    });

    const result = await handleFetchRssFeed(
      {
        urls: [
          "https://bad.test/feed.xml",
          "https://broken.test/feed.xml",
          "https://good.test/feed.xml",
        ].join("\n"),
      },
      undefined,
    );

    expect(result.success).toBe(true);
    expect(result.message).toBe("Fetched 1 items from 1/3 feeds (2 feeds failed)");
    expect(result.data.warnings).toEqual([
      "https://bad.test/feed.xml: HTTP 500",
      "https://broken.test/feed.xml: Unrecognized feed format",
    ]);
    expect(result.data.items).toHaveLength(1);
    expect(result.logs?.filter((entry: { type: string }) => entry.type === "warning")).toHaveLength(
      2,
    );
  });

  it("fails the node when every feed fails", async () => {
    fetchMock.mockResolvedValue(xmlResponse("missing", 404));

    const result = await handleFetchRssFeed(
      { urls: "https://a.test/feed.xml\nhttps://b.test/feed.xml" },
      undefined,
    );

    expect(result.success).toBe(false);
    expect(result.message).toBe("All 2 feeds failed");
    expect(result.data.items).toEqual([]);
    expect(result.data.warnings).toEqual([
      "https://a.test/feed.xml: HTTP 404",
      "https://b.test/feed.xml: HTTP 404",
    ]);
    expect(result.logs).toEqual([
      expect.objectContaining({ type: "info", message: "Starting Fetch RSS Feed..." }),
      expect.objectContaining({ type: "warning" }),
      expect.objectContaining({ type: "warning" }),
      expect.objectContaining({ type: "error", message: "All 2 feeds failed" }),
      expect.objectContaining({
        type: "info",
        message: `Output: ${JSON.stringify(result.data, null, 2)}`,
      }),
    ]);
  });

  it("aborts a slow feed after the per-request timeout and keeps the healthy feed", async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation((url: string, init?: RequestInit) => {
      if (url === "https://slow.test/feed.xml") {
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            const error = new Error("aborted");
            error.name = "AbortError";
            reject(error);
          });
        });
      }
      return Promise.resolve(
        xmlResponse(rssFeed("Fast", rssItem("Fast item", "https://fast.test/1", ""))),
      );
    });

    const pending = handleFetchRssFeed(
      { urls: "https://slow.test/feed.xml\nhttps://fast.test/feed.xml" },
      undefined,
    );
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
    const result = await pending;

    expect(result.success).toBe(true);
    expect(result.data.warnings).toEqual([
      `https://slow.test/feed.xml: Timed out after ${REQUEST_TIMEOUT_MS}ms`,
    ]);
    expect(result.data.items).toHaveLength(1);
  });

  it("applies the default, configured and hard-capped maxItems limits", async () => {
    const manyItems = Array.from({ length: HARD_MAX_ITEMS + 5 }, (_, index) =>
      rssItem(
        `Item ${index}`,
        `https://many.test/${index}`,
        new Date(Date.UTC(2026, 11, 1, 0, index)).toUTCString(),
      ),
    ).join("");
    fetchMock.mockResolvedValue(xmlResponse(rssFeed("Many", manyItems)));

    const defaultResult = await handleFetchRssFeed(
      { urls: "https://many.test/feed.xml" },
      undefined,
    );
    expect(defaultResult.data.items).toHaveLength(DEFAULT_MAX_ITEMS);

    const zeroResult = await handleFetchRssFeed(
      { urls: "https://many.test/feed.xml", maxItems: "0" },
      undefined,
    );
    expect(zeroResult.data.items).toHaveLength(1);

    const cappedResult = await handleFetchRssFeed(
      { urls: "https://many.test/feed.xml", maxItems: "999" },
      undefined,
    );
    expect(cappedResult.data.items).toHaveLength(HARD_MAX_ITEMS);
  });
});

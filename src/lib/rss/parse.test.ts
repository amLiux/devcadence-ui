import { describe, expect, it } from "vitest";
import { parseFeed } from "./parse";

const RSS_XML = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <title>Example News</title>
    <link>https://example.com/</link>
    <item>
      <title><![CDATA[Hello &amp; welcome]]></title>
      <link>https://example.com/post-1?utm_source=rss</link>
      <description><![CDATA[<p>First <b>story</b> here.</p>]]></description>
      <pubDate>Mon, 16 Dec 2026 10:00:00 GMT</pubDate>
    </item>
    <item>
      <title>Second &amp; third</title>
      <link>/relative-post</link>
      <description>&lt;p&gt;Encoded summary&lt;/p&gt;</description>
      <dc:date>2026-12-15T08:30:00Z</dc:date>
    </item>
  </channel>
</rss>`;

const ATOM_XML = `<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Atom Daily</title>
  <updated>2026-12-16T09:00:00Z</updated>
  <entry>
    <title>Atom One</title>
    <link rel="self" href="https://atomexample.com/feed/one" />
    <link rel="alternate" href="https://atomexample.com/posts/one" />
    <published>2026-12-16T09:00:00Z</published>
    <updated>2026-12-16T09:05:00Z</updated>
    <summary>Summary one</summary>
  </entry>
  <entry>
    <title>Atom Two</title>
    <link href="https://atomexample.com/posts/two" />
    <updated>2026-12-15T12:00:00Z</updated>
    <content type="html">&lt;p&gt;Content two&lt;/p&gt;</content>
  </entry>
</feed>`;

describe("parseFeed", () => {
  it("parses RSS 2.0 items with CDATA, entities, relative links and dc:date", () => {
    const feed = parseFeed(RSS_XML, "https://example.com/rss.xml");

    expect(feed.source).toBe("Example News");
    expect(feed.items).toHaveLength(2);
    expect(feed.items[0]).toEqual({
      title: "Hello & welcome",
      link: "https://example.com/post-1?utm_source=rss",
      summary: "First story here.",
      published: "2026-12-16T10:00:00.000Z",
      source: "Example News",
      feedUrl: "https://example.com/rss.xml",
    });
    expect(feed.items[1]).toEqual({
      title: "Second & third",
      link: "https://example.com/relative-post",
      summary: "Encoded summary",
      published: "2026-12-15T08:30:00.000Z",
      source: "Example News",
      feedUrl: "https://example.com/rss.xml",
    });
  });

  it("parses Atom entries, preferring alternate links and published dates", () => {
    const feed = parseFeed(ATOM_XML, "https://atomexample.com/atom.xml");

    expect(feed.source).toBe("Atom Daily");
    expect(feed.items).toHaveLength(2);
    expect(feed.items[0]).toEqual({
      title: "Atom One",
      link: "https://atomexample.com/posts/one",
      summary: "Summary one",
      published: "2026-12-16T09:00:00.000Z",
      source: "Atom Daily",
      feedUrl: "https://atomexample.com/atom.xml",
    });
    expect(feed.items[1]).toEqual({
      title: "Atom Two",
      link: "https://atomexample.com/posts/two",
      summary: "Content two",
      published: "2026-12-15T12:00:00.000Z",
      source: "Atom Daily",
      feedUrl: "https://atomexample.com/atom.xml",
    });
  });

  it("uses an empty published value when the date is missing or invalid", () => {
    const feed = parseFeed(
      `<rss><channel><title>Undated</title><item><title>No date</title><link>https://x.test/a</link><pubDate>not a date</pubDate></item></channel></rss>`,
      "https://x.test/feed.xml",
    );

    expect(feed.items[0].published).toBe("");
  });

  it("falls back to the feed hostname when the channel has no title", () => {
    const feed = parseFeed(
      `<rss><channel><item><title>Only item</title></item></channel></rss>`,
      "https://feeds.example.com/news.xml",
    );

    expect(feed.source).toBe("feeds.example.com");
  });

  it("returns an empty item list for a valid feed with no entries", () => {
    expect(
      parseFeed(
        `<rss version="2.0"><channel><title>Empty</title></channel></rss>`,
        "https://example.com/empty.xml",
      ),
    ).toEqual({ source: "Empty", items: [] });
  });

  it("rejects unrecognized and malformed XML", () => {
    expect(() => parseFeed("", "https://x.test/feed.xml")).toThrow("Empty feed response");
    expect(() =>
      parseFeed("<html><body>Not a feed</body></html>", "https://x.test/feed.xml"),
    ).toThrow("Unrecognized feed format");
    expect(() => parseFeed("<rss><channel><title>Broken", "https://x.test/feed.xml")).toThrow(
      "Malformed feed XML",
    );
  });
});

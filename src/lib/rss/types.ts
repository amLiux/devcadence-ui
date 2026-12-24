export interface FeedItem {
  title: string;
  link: string;
  summary: string;
  published: string;
  source: string;
  feedUrl: string;
}

export interface ParsedFeed {
  source: string;
  items: FeedItem[];
}

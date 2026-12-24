import { toString as cronToString } from "cronstrue";

type Meta = Record<string, string>;

export interface SummaryOptions {
  /** id → name lookup for Call Workflow targets, so renames show up live. */
  workflowNames?: Record<string, string>;
}

type Summarizer = (meta: Meta, options: SummaryOptions) => string | null;

/** Hard character cap for a card preview, independent of the rendered width. */
export const MAX_PREVIEW_CHARS = 60;

/** Collapses whitespace so multi-line values fit on a single card line. */
function collapse(value: string | undefined): string {
  return (value ?? "").replace(/\s+/g, " ").trim();
}

function cap(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

/** Shortens opaque identifiers (Slack ids, Discord snowflakes) for display. */
function shortenId(value: string, keep = 6): string {
  return value.length > keep + 3 ? `${value.slice(0, keep)}…` : value;
}

/** Appends the configured output name, when the node defines one. */
function withOutput(summary: string | null, meta: Meta): string | null {
  const outputName = collapse(meta.outputName);
  if (!summary) return outputName || null;
  return outputName ? `${summary} → ${outputName}` : summary;
}

/** Slack accepts either a channel name (#general) or a channel id (C1234567890). */
function formatSlackChannel(value: string | undefined): string | null {
  const raw = collapse(value).replace(/^#/, "");
  if (!raw) return null;
  if (/^[CGD][A-Z0-9]{8,}$/i.test(raw)) return `#${shortenId(raw)}`;
  return `#${raw}`;
}

/** Discord channels are always numeric snowflakes, so they are always shortened. */
function formatDiscordChannel(value: string | undefined): string | null {
  const raw = collapse(value).replace(/^#/, "");
  if (!raw) return null;
  return `#${shortenId(raw)}`;
}

/** Number of non-empty mapKey_N entries configured in a Build JSON node. */
function countJsonFields(meta: Meta): number {
  let count = 0;
  for (const [key, value] of Object.entries(meta)) {
    if (!key.startsWith("mapKey_")) continue;
    if (collapse(value)) count += 1;
  }
  return count;
}

/** Renders a cron expression as human text, falling back to the raw value. */
function formatCron(value: string): string | null {
  const cron = collapse(value);
  if (!cron) return null;
  try {
    return cronToString(cron);
  } catch {
    return cron;
  }
}

/** Shows the host of the first configured feed, plus a count of the rest. */
function feedSummary(meta: Meta): string | null {
  const lines = (meta.urls || meta.url || "")
    .split(/\r?\n/)
    .map((line) => collapse(line))
    .filter(Boolean);
  if (lines.length === 0) return null;
  let host = lines[0];
  try {
    host = new URL(lines[0]).hostname.replace(/^www\./, "");
  } catch {
    // Keep the raw value when it is not a valid URL (e.g. unresolved template).
  }
  const extra = lines.length > 1 ? ` +${lines.length - 1}` : "";
  return `${host}${extra}`;
}

/** Shows the target repository, optionally followed by a detail. */
function repoSummary(meta: Meta, detail?: string | null): string | null {
  const repo = collapse(meta.repo);
  if (!repo) return null;
  const suffix = collapse(detail ?? "");
  return suffix ? `${repo} · ${suffix}` : repo;
}

/** Shows a repository plus an issue or pull request number. */
function repoNumberSummary(meta: Meta, detail?: string | null): string | null {
  const repo = collapse(meta.repo);
  const number = collapse(meta.issueNumber) || collapse(meta.prNumber);
  if (!repo) return null;
  if (!number) return repoSummary(meta, detail);
  const suffix = collapse(detail ?? "");
  return suffix ? `${repo}#${number} · ${suffix}` : `${repo}#${number}`;
}

/**
 * One summarizer per node title. Each returns a single-line preview of what the
 * node is configured to do, or null when nothing meaningful is set yet.
 *
 * Only display-safe fields are read — never headers, bodies, tokens or
 * connection ids.
 */
const SUMMARIZERS: Record<string, Summarizer> = {
  Conditional: (meta) => {
    const expression = collapse(meta.expression);
    return withOutput(expression ? `if ${expression}` : null, meta);
  },

  "Transform Data": (meta) => {
    const expression = collapse(meta.expression);
    return withOutput(expression || null, meta);
  },

  "Call Workflow": (meta, options) => {
    const workflowId = collapse(meta.workflowId);
    const name =
      (workflowId && options.workflowNames?.[workflowId]) ||
      collapse(meta.workflowName) ||
      workflowId;
    return name ? `→ ${name}` : null;
  },

  "For Each": (meta, options) => {
    const workflowId = collapse(meta.workflowId);
    const name =
      (workflowId && options.workflowNames?.[workflowId]) ||
      collapse(meta.workflowName) ||
      workflowId;
    if (!name) return null;
    const max = collapse(meta.maxItems) || "25";
    return `${name} · max ${max}`;
  },

  "HTTP Request": (meta) => {
    const url = collapse(meta.url);
    if (!url) return null;
    return `${(meta.method || "GET").toUpperCase()} ${url}`;
  },

  "Fetch RSS Feed": (meta) => withOutput(feedSummary(meta), meta),

  "Send Slack Message": (meta) => {
    const channel = formatSlackChannel(meta.channel);
    const text = collapse(meta.text);
    if (channel && text) return `${channel} · ${cap(text, 60)}`;
    return channel ?? (text ? `"${cap(text, 60)}"` : null);
  },

  "Send Email": (meta) => {
    const to = collapse(meta.to);
    const subject = collapse(meta.subject);
    if (to && subject) return `${to} · "${cap(subject, 60)}"`;
    if (to) return to;
    return subject ? `"${cap(subject, 60)}"` : null;
  },

  "Send Gmail": (meta) => {
    const to = collapse(meta.to);
    const subject = collapse(meta.subject);
    if (to && subject) return `${to} · "${cap(subject, 60)}"`;
    if (to) return to;
    return subject ? `"${cap(subject, 60)}"` : null;
  },

  "Search Emails": (meta) => {
    const query = collapse(meta.query);
    const max = collapse(meta.maxResults);
    if (query && max) return `${cap(query, 40)} · ${max}`;
    return query ? cap(query, 60) : max ? `first ${max}` : null;
  },

  "Reply to Email": (meta) => {
    const text = collapse(meta.body);
    return text ? cap(text, 60) : null;
  },

  "Watch Emails": (meta) => {
    const query = collapse(meta.query);
    const cron = formatCron(meta.cron);
    if (query && cron) return `${cap(query, 40)} · ${cron}`;
    return query ? cap(query, 60) : cron;
  },

  "New Calendar Event": (meta) => {
    const calendar = collapse(meta.calendarId) || "primary";
    const cron = formatCron(meta.cron);
    return cron ? `${calendar} · ${cron}` : calendar;
  },

  "List Events": (meta) => {
    const calendar = collapse(meta.calendarId) || "primary";
    const query = collapse(meta.query);
    return query ? `${calendar} · ${cap(query, 40)}` : calendar;
  },

  "Create Event": (meta) => {
    const summary = collapse(meta.summary);
    const start = collapse(meta.start);
    if (summary && start) return `${cap(summary, 40)} · ${cap(start, 16)}`;
    return summary ? cap(summary, 60) : start ? cap(start, 60) : null;
  },

  "Upload File": (meta) => {
    const name = collapse(meta.fileName);
    return name ? cap(name, 60) : null;
  },

  "List Files": (meta) => {
    const query = collapse(meta.query);
    return query ? cap(query, 60) : null;
  },

  "Read Rows": (meta) => {
    const range = collapse(meta.range);
    return range ? cap(range, 60) : null;
  },

  "Append Rows": (meta) => {
    const range = collapse(meta.range);
    const rows = collapse(meta.rows);
    if (range && rows) return `${range} · ${cap(rows, 40)}`;
    return range ? cap(range, 60) : null;
  },

  "Create Document": (meta) => {
    const title = collapse(meta.title);
    return title ? cap(title, 60) : null;
  },

  "Read Document": (meta) => {
    const id = collapse(meta.documentId);
    return id ? shortenId(id, 10) : null;
  },

  "Append Text": (meta) => {
    const text = collapse(meta.text);
    return text ? cap(text, 60) : null;
  },











  "PostgreSQL Query": (meta) => {
    const sql = collapse(meta.sql);
    return sql ? cap(sql, 120) : null;
  },

  "PostgreSQL Insert": (meta) => collapse(meta.table) || null,

  "PostgreSQL Update": (meta) => collapse(meta.table) || null,

  "PostgreSQL Delete": (meta) => collapse(meta.table) || null,

  "Send Discord Message": (meta) => {
    const channel = formatDiscordChannel(meta.channelId);
    const content = collapse(meta.content);
    if (channel && content) return `${channel} · ${cap(content, 60)}`;
    return channel ?? (content ? `"${cap(content, 60)}"` : null);
  },

  "Read Discord Messages": (meta) => {
    const channel = formatDiscordChannel(meta.channelId);
    const limit = collapse(meta.limit);
    if (channel && limit) return `${channel} · last ${limit}`;
    return channel ?? (limit ? `last ${limit}` : null);
  },

  "Send Direct Message": (meta) => {
    const user = collapse(meta.userId);
    const content = collapse(meta.content);
    if (user && content) return `@${shortenId(user)} · ${cap(content, 60)}`;
    if (user) return `@${shortenId(user)}`;
    return content ? `"${cap(content, 60)}"` : null;
  },

  Prompt: (meta) => {
    const prompt = collapse(meta.prompt);
    return prompt ? cap(prompt, 100) : null;
  },

  Classify: (meta) => {
    const categories = collapse(meta.categories);
    return categories || null;
  },

  Extract: (meta) => {
    const fields = collapse(meta.fields);
    return fields || null;
  },

  Schedule: (meta) => formatCron(meta.cron),

  "Retry Loop": (meta) => {
    const url = collapse(meta.url);
    const retries = collapse(meta.maxRetries);
    if (!url) return null;
    const method = (collapse(meta.method) || "GET").toUpperCase();
    return retries ? `${method} ${url} · ${retries} retries` : `${method} ${url}`;
  },

  "Create Issue": (meta) => {
    const title = collapse(meta.title);
    return repoSummary(meta, title ? `"${cap(title, 40)}"` : null);
  },

  "Add Comment": (meta) => repoNumberSummary(meta),

  "Add Label": (meta) => repoNumberSummary(meta, collapse(meta.label)),

  "Request Review": (meta) => repoNumberSummary(meta, collapse(meta.reviewers)),

  "Listen Commits": (meta) => repoSummary(meta, collapse(meta.branch)),

  "Listen Pull Requests": (meta) => repoSummary(meta, collapse(meta.events)),

  "Listen Issues": (meta) => repoSummary(meta, collapse(meta.events)),

  "Listen Comments": (meta) => repoSummary(meta, collapse(meta.filter)),

  "Listen Releases": (meta) => repoSummary(meta),

  "Scan Dependencies": (meta) => {
    const severity = collapse(meta.severityFilter);
    const label = severity && severity !== "all" ? `${severity}+` : null;
    return withOutput(repoSummary(meta, label), meta);
  },

  "Build JSON": (meta) => {
    const count = countJsonFields(meta);
    if (count === 0) return null;
    return withOutput(`${count} ${count === 1 ? "field" : "fields"}`, meta);
  },
};

/**
 * Builds the one-line preview rendered on a node card.
 *
 * Returns null when the node type has no summarizer or when the relevant
 * metadata is still empty, so callers can fall back to the palette description.
 */
export function summarizeNode(
  meta: Meta | undefined,
  title: string,
  options: SummaryOptions = {},
): string | null {
  if (!meta) return null;
  const summarizer = SUMMARIZERS[title];
  if (!summarizer) return null;
  try {
    const summary = summarizer(meta, options);
    return summary && summary.trim() ? cap(summary.trim(), MAX_PREVIEW_CHARS) : null;
  } catch {
    return null;
  }
}

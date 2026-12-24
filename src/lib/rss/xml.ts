const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  hellip: "…",
  mdash: "—",
  ndash: "–",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  copy: "©",
};

const TAG_PREFIX = "(?:[\\w-]+:)?";
const CDATA_PATTERN = /<!\[CDATA\[([\s\S]*?)\]\]>/g;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function safeCodePoint(code: number, fallback: string): string {
  if (!Number.isInteger(code) || code < 0 || code > 0x10ffff) return fallback;
  try {
    return String.fromCodePoint(code);
  } catch {
    return fallback;
  }
}

function decodeEntity(entity: string, match: string): string {
  if (entity.startsWith("#")) {
    const hex = entity[1] === "x" || entity[1] === "X";
    const code = Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
    return safeCodePoint(code, match);
  }
  return NAMED_ENTITIES[entity.toLowerCase()] ?? match;
}

/** Decodes named and numeric XML/HTML entities, leaving unknown entities alone. */
export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) =>
    decodeEntity(entity, match),
  );
}

/** Turns an XML text fragment into clean plain text (CDATA, entities, HTML tags, whitespace). */
export function cleanText(raw?: string | null): string {
  if (!raw) return "";
  const unwrapped = raw.replace(CDATA_PATTERN, "$1");
  return decodeEntities(unwrapped)
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Returns the first text content for a tag, accepting optional namespace prefixes. */
export function readTag(block: string, tag: string): string | undefined {
  const name = escapeRegex(tag);
  const pattern = new RegExp(
    `<${TAG_PREFIX}${name}\\b[^>]*>([\\s\\S]*?)<\\/${TAG_PREFIX}${name}>`,
    "i",
  );
  return block.match(pattern)?.[1];
}

/** Returns the inner content of every matching element block. */
export function readBlocks(xml: string, tag: string): string[] {
  const name = escapeRegex(tag);
  const pattern = new RegExp(
    `<${TAG_PREFIX}${name}\\b[^>]*>([\\s\\S]*?)<\\/${TAG_PREFIX}${name}>`,
    "gi",
  );
  return [...xml.matchAll(pattern)].map((match) => match[1]);
}

/** Returns every opening tag (with attributes) for a tag name. */
export function readOpeningTags(block: string, tag: string): string[] {
  const name = escapeRegex(tag);
  const pattern = new RegExp(`<${TAG_PREFIX}${name}\\b[^>]*>`, "gi");
  return [...block.matchAll(pattern)].map((match) => match[0]);
}

/** Parses the attributes of a single opening tag into a lowercase-keyed record. */
export function parseAttributes(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const pattern = /([\w:-]+)\s*=\s*("([^"]*)"|'([^']*)')/g;
  for (const match of tag.matchAll(pattern)) {
    attrs[match[1].toLowerCase()] = decodeEntities(match[3] ?? match[4] ?? "");
  }
  return attrs;
}

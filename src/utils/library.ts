import type { CollectionEntry } from "astro:content";
import rawLibraryData from "../data/library.json";
import type { SourceEntry } from "./archive";

export type HighlightSourceType =
  | "readwise-books"
  | "readwise-articles"
  | "readwise-tweets";

export interface CurrentBook {
  slug: string;
  title: string;
  author: string;
  startedAt: string | null;
  startedDateIso: string | null;
  progress: number | null;
  pages: number | null;
  format: string | null;
  language: "english" | "hindi";
  cover: string | null;
}

export interface LibraryBook {
  slug: string;
  title: string;
  author: string;
  finishedAt: string;
  finishedDateIso: string;
  rating: number | null;
  pages: number | null;
  format: string | null;
  language: "english" | "hindi";
  cover: string | null;
  thumb: string | null;
  genres?: string[];
  publishedYear?: string;
  publisher?: string;
  isbn13?: string;
  isbn10?: string;
  openlibraryUrl?: string;
  description?: string;
  inlineNotes?: string[];
}

export interface LibrarySnapshot {
  exported: string;
  currentBook: CurrentBook | null;
  books: LibraryBook[];
}

export interface ParsedHighlightItem {
  text: string;
  isDevanagari: boolean;
  note?: string;
  linkLabel?: string;
  linkUrl?: string;
}

export const HIGHLIGHT_SOURCE_LABELS: Record<HighlightSourceType, string> = {
  "readwise-books": "Book notes",
  "readwise-articles": "Articles",
  "readwise-tweets": "Tweets",
};

const IMAGE_PATTERN = /!\[[^\]]*\]\(([^)]+)\)/;
export const DEVANAGARI_PATTERN = /[\u0900-\u097F]/;
const BOOK_DESCRIPTION_NOISE = [
  /^Genre::/i,
  /^Author:/i,
  /^👀\s*Next Assessment Date::/i,
  /^Readwise notes for /i,
];

export const isDevanagari = (value: string) => DEVANAGARI_PATTERN.test(value);

export const getLibrarySnapshot = (): LibrarySnapshot =>
  rawLibraryData as LibrarySnapshot;

export const getCurrentBook = (): CurrentBook | null =>
  getLibrarySnapshot().currentBook;

export const getFinishedBooks = (): LibraryBook[] =>
  getLibrarySnapshot().books;

export const getFinishedBookBySlug = (slug: string): LibraryBook | null =>
  getFinishedBooks().find((b) => b.slug === slug) ?? null;

/* Archive / SearchMeta / sitemap adapter so every finished book uses its IST
   finish calendar date and stays 1-to-1 with Pagefind and /archive. */
export const toArchiveBookEntries = (): SourceEntry[] =>
  getFinishedBooks().map((book) => ({
    id: book.slug,
    data: {
      title: book.title,
      date: new Date(`${book.finishedDateIso}T00:00:00.000Z`),
      draft: false,
      tags: ["books"],
    },
  }));

export const toArchiveBookEntry = (book: LibraryBook): SourceEntry => ({
  id: book.slug,
  data: {
    title: book.title,
    date: new Date(`${book.finishedDateIso}T00:00:00.000Z`),
    draft: false,
    tags: ["books"],
  },
});

const normalizeWhitespace = (value: string) =>
  value.replace(/\s+/g, " ").trim();

const escapeRegExp = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/* Extract a level-2 markdown section up to the next level-2 heading or EOF. */
const extractSection = (body: string, heading: string) => {
  const startPattern = new RegExp(
    `^## ${escapeRegExp(heading)}\\s*\\r?\\n+([\\s\\S]*)`,
    "m",
  );
  const match = body.match(startPattern);
  if (!match) return "";
  return match[1].split(/\r?\n## /)[0].trim();
};

const parseMetadataSection = (body: string) => {
  const section = extractSection(body, "Metadata");
  const metadata = new Map<string, string>();

  section.split("\n").forEach((line) => {
    const match = line.match(/^-\s+([^:]+):\s*(.+)$/);
    if (!match) {
      return;
    }

    metadata.set(match[1].trim().toLowerCase(), match[2].trim());
  });

  return metadata;
};

const parseHighlightBlocks = (body: string) => {
  const section = extractSection(body, "Highlights");
  if (!section) return [];
  const lines = section.split("\n");
  const blocks: string[] = [];
  let current: string[] = [];

  const flush = () => {
    const next = current.join("\n").trim();
    if (next) {
      blocks.push(next);
    }
    current = [];
  };

  lines.forEach((line) => {
    if (/^-\s/.test(line)) {
      flush();
      current.push(line);
      return;
    }

    if (!current.length) {
      return;
    }

    if (/^\s{2,}\S/.test(line) || line === "") {
      current.push(line);
      return;
    }

    flush();
  });

  flush();

  return blocks;
};

const stripMarkdown = (value: string) =>
  normalizeWhitespace(
    value
      .replace(/^-[\s]*/, "")
      .replace(/!\[[^\]]*\]\(([^)]+)\)/g, "")
      .replace(/\(\[[^\]]+\]\(https?:\/\/[^)]+\)\)/g, "")
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1")
      .replace(/https?:\/\/\S+/g, "")
      .replace(/[_*`>#]/g, " ")
      .replace(/\(\s*\)/g, " "),
  );

/* Parse Readwise highlight bullet blocks into structured quotes + optional location links. */
export const parseHighlightItems = (body: string): ParsedHighlightItem[] => {
  const blocks = parseHighlightBlocks(body);
  const items: ParsedHighlightItem[] = [];

  for (const block of blocks) {
    const lines = block.split("\n");
    const noteLines: string[] = [];
    const quoteLines: string[] = [];

    for (const line of lines) {
      const noteMatch = line.match(/^\s+-\s+Note:\s*(.+)$/i);
      if (noteMatch) {
        noteLines.push(noteMatch[1].trim());
      } else {
        quoteLines.push(line);
      }
    }

    let rawQuote = quoteLines.join(" ").replace(/^-\s*/, "").trim();
    let linkLabel: string | undefined;
    let linkUrl: string | undefined;

    const trailingLink = rawQuote.match(
      /\s*\(\[([^\]]+)\]\((https?:\/\/[^)]+)\)\)\s*$/,
    );
    if (trailingLink) {
      linkLabel = trailingLink[1].replace(/\u00a0/g, " ").trim();
      linkUrl = trailingLink[2].trim();
      rawQuote = rawQuote.slice(0, trailingLink.index).trim();
    } else {
      const inlineLink = rawQuote.match(
        /\s*\[([^\]]+)\]\((https?:\/\/[^)]+)\)\s*$/,
      );
      if (inlineLink && /^(Location|View|Page|Chapter)/i.test(inlineLink[1])) {
        linkLabel = inlineLink[1].replace(/\u00a0/g, " ").trim();
        linkUrl = inlineLink[2].trim();
        rawQuote = rawQuote.slice(0, inlineLink.index).trim();
      }
    }

    // Strip embedded markdown images and simplify inline markdown syntax
    const cleaned = normalizeWhitespace(
      rawQuote
        .replace(/!\[[^\]]*\]\(([^)]+)\)/g, "")
        .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1")
        .replace(/\*\*([^*]+)\*\*/g, "$1")
        .replace(/__([^_]+)__/g, "$1")
        .replace(/^>\s*/, "")
        .replace(/\u201d$/g, (m, _offset, str) =>
          // Drop unmatched trailing closing curly quote left over by Kindle exports
          str.includes("\u201c") ? m : "",
        ),
    );

    if (!cleaned) continue;

    items.push({
      text: cleaned,
      isDevanagari: DEVANAGARI_PATTERN.test(cleaned),
      ...(noteLines.length ? { note: noteLines.join(" ") } : {}),
      ...(linkLabel && linkUrl ? { linkLabel, linkUrl } : {}),
    });
  }

  return items;
};

const cleanAuthor = (value: string) => {
  const trimmed = value.replace(/^Author:\s*/i, "").trim();
  if (!trimmed.includes("/")) {
    return trimmed;
  }

  const parts = trimmed
    .split("/")
    .map((part) => part.trim())
    .filter(Boolean);
  return parts.at(-1) ?? trimmed;
};

export const extractCoverImage = (body: string) =>
  body.match(IMAGE_PATTERN)?.[1] ?? "";

export const normalizeBookDescription = (description: string) => {
  const trimmed = description.trim();
  if (
    !trimmed ||
    BOOK_DESCRIPTION_NOISE.some((pattern) => pattern.test(trimmed))
  ) {
    return "";
  }
  return trimmed.replace(/^>\s*/, "").trim();
};

export const splitBilingualTitle = (title: string) => {
  const sep = title.match(/\s*[।/]\s*/u);
  if (!sep || sep.index === undefined) {
    return { primary: title.trim(), secondary: "" };
  }
  const left = title.slice(0, sep.index).trim();
  const right = title.slice(sep.index + sep[0].length).trim();
  if (left && right && !DEVANAGARI_PATTERN.test(left) && DEVANAGARI_PATTERN.test(right)) {
    return { primary: left, secondary: right };
  }
  return { primary: title.trim(), secondary: "" };
};

export const normalizeBookTitle = (value: string) =>
  value
    .toLowerCase()
    .replace(/^\(book\)\s*/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

const titleMatches = (left: string, right: string) => {
  if (!left || !right) {
    return false;
  }

  return left === right || left.includes(right) || right.includes(left);
};

const slugOfId = (id: string) => id.replace(/\.md$/, "");

export const findBookHighlights = (
  bookTitle: string,
  highlights: CollectionEntry<"highlights">[],
  bookSlug?: string,
) => {
  const bookKey = normalizeBookTitle(bookTitle);

  return highlights
    .filter((item) => getHighlightMeta(item).sourceType === "readwise-books")
    .filter((item) => {
      const hlSlug = slugOfId(item.id);
      if (bookSlug && (hlSlug === bookSlug || hlSlug === `${bookSlug}-2`)) {
        return true;
      }
      return titleMatches(bookKey, normalizeBookTitle(item.data.title));
    })
    .sort((left, right) => {
      const leftSlugMatch = bookSlug && slugOfId(left.id) === bookSlug ? 1 : 0;
      const rightSlugMatch = bookSlug && slugOfId(right.id) === bookSlug ? 1 : 0;
      if (rightSlugMatch !== leftSlugMatch) return rightSlugMatch - leftSlugMatch;

      const leftKey = normalizeBookTitle(left.data.title);
      const rightKey = normalizeBookTitle(right.data.title);
      const leftIsExact = leftKey === bookKey ? 1 : 0;
      const rightIsExact = rightKey === bookKey ? 1 : 0;

      return rightIsExact - leftIsExact;
    });
};

export const findRelatedBook = (
  highlightTitle: string,
  books: LibraryBook[],
  highlightSlug?: string,
): LibraryBook | null => {
  const highlightKey = normalizeBookTitle(highlightTitle);

  if (highlightSlug) {
    const cleanSlug = highlightSlug.replace(/-\d+$/, "");
    const bySlug = books.find(
      (b) => b.slug === highlightSlug || b.slug === cleanSlug,
    );
    if (bySlug) return bySlug;
  }

  return (
    books.find((item) =>
      titleMatches(highlightKey, normalizeBookTitle(item.title)),
    ) ?? null
  );
};

export const getHighlightMeta = (item: CollectionEntry<"highlights">) => {
  const body = item.body ?? "";
  const metadata = parseMetadataSection(body);
  const items = parseHighlightItems(body);
  const preview = items.length ? items[0].text : stripMarkdown(body);
  const author = cleanAuthor(
    metadata.get("author") || item.data.description || "Unknown source",
  );
  const sourceUrl = metadata.get("url") || item.data.source_url || "";
  const sourceType = (item.data.category ||
    "readwise-articles") as HighlightSourceType;
  const language = DEVANAGARI_PATTERN.test(`${item.data.title} ${preview}`)
    ? "hindi"
    : "english";

  return {
    author,
    coverImage: extractCoverImage(body),
    highlightCount: items.length,
    items,
    language,
    preview,
    sourceType,
    sourceLabel: HIGHLIGHT_SOURCE_LABELS[sourceType] ?? "Highlights",
    sourceUrl,
  };
};

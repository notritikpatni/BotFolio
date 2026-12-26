#!/usr/bin/env node
/**
 * Refresh src/data/library.json from a Readwise Books snapshot JSON file.
 * Keeps only public display fields (no keys, tokens, private notes, reader ids,
 * or emails), merges bibliographic metadata from existing finished book markdown
 * files, and optionally downloads + resizes book covers to local WebP assets.
 *
 * Usage:
 *   node scripts/library-refresh.mjs --input <snapshot.json> [--download-covers]
 */

import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

const repoRoot = process.cwd();
const booksDir = path.join(repoRoot, "src", "content", "books");
const outputJsonPath = path.join(repoRoot, "src", "data", "library.json");
const coversDir = path.join(repoRoot, "public", "covers");
const thumbsDir = path.join(coversDir, "thumb");

const DEVANAGARI_RE = /[\u0900-\u097F]/;

/* Books whose snapshot title differs in spelling/script from an existing
   finished markdown slug so established URLs never break. */
const SNAPSHOT_TITLE_TO_SLUG = new Map([
  ["fire and blood", "fire-and-blood"],
  ["knight of the seven kingdom pb international edition", "a-knight-of-the-seven-kingdoms"],
  ["द ल ल दरब र", "delhi-darbar"],
  ["दिल्ली दरबार", "delhi-darbar"],
  ["scion of ikshvaku", "scion-of-ishvaku"],
  ["agatha christie mystereous affair style paperback jan 01 1951 christie agatha", "the-mysterious-affair-at-styles"],
  ["the a b c murders a hercule poirot mystery", "the-abc-muders"],
  ["the casebook of sherlock holmes", "the-case-book-of-sherlock-holmes"],
  ["absent in spring", "absent-in-the-spring"],
  ["up 65", "yupi-65"],
]);

/* Clean display titles for noisy Readwise Books imports. */
const CLEAN_TITLE_OVERRIDES = new Map([
  ["a-knight-of-the-seven-kingdoms", "A Knight of the Seven Kingdoms"],
  ["the-mysterious-affair-at-styles", "The Mysterious Affair at Styles"],
  ["the-abc-muders", "The A.B.C. Murders"],
  ["the-racketeer", "The Racketeer"],
  ["camino-island", "Camino Island"],
  ["lord-edgware-dies", "Lord Edgware Dies"],
  ["man-tiger", "Man Tiger"],
  ["absent-in-the-spring", "Absent in the Spring"],
  ["october-junction", "October Junction"],
  ["musafir-cafe", "Musafir Cafe"],
  ["when-we-believed-in-mermaids", "When We Believed in Mermaids"],
  ["baaghi-ballia", "Baaghi Ballia"],
  ["yupi-65", "UP 65 / यूपी 65"],
  ["dark-horse", "Dark Horse । डार्क हॉर्स"],
  ["bahut-door-kitna-door-hota-hai", "Bahut Door, Kitna Door Hota Hai । बहुत दूर, कितना दूर होता है"],
  ["aako-baako", "Aako Baako । आको-बाको"],
  ["ibnebatuti", "Ibnebatuti । इब्नेबतूती"],
  ["gaban", "Gaban"],
  ["bali-umar", "Bali Umar"],
  ["kulfi-and-cappuccino", "Kulfi and Cappuccino"],
  ["masala-chay", "Masala Chay"],
  ["non-resident-bihari", "Non Resident Bihari"],
  ["sharten-laagoo", "Sharten Laagoo"],
  ["the-fellowship-of-the-ring", "The Fellowship of the Ring"],
  ["murder-on-the-orient-express", "Murder on the Orient Express"],
  ["death-on-the-nile", "Death on the Nile"],
  ["sad-cypress", "Sad Cypress"],
  ["five-little-pigs", "Five Little Pigs"],
  ["the-sign-of-four", "The Sign of Four"],
  ["the-hound-of-the-baskervilles", "The Hound of the Baskervilles"],
  ["a-storm-of-swords", "A Storm of Swords"],
  ["sita-warrior-of-mithila", "Sita: Warrior of Mithila"],
  ["the-adventures-of-sherlock-holmes", "The Adventures of Sherlock Holmes"],
  ["the-return-of-sherlock-holmes", "The Return of Sherlock Holmes"],
  ["a-dance-with-dragons", "A Dance with Dragons"],
  ["de-coding-the-technical-interview-process", "De-Coding the Technical Interview Process"],
]);

/* Confirmed Hindi titles without Devanagari script or "(Hindi)" suffix. */
const HINDI_SLUGS = new Set([
  "tumhari-auqat-kya-hai-piyush-mishra",
  "yaar-papa",
  "nirmala",
  "janata-store",
  "dehaati-ladke",
  "namak-swadanusar",
  "barricade",
  "sharten-laagoo",
  "aughad",
  "baaghi-ballia",
  "delhi-darbar",
  "yupi-65",
  "october-junction",
  "musafir-cafe",
  "kulfi-and-cappuccino",
  "masala-chay",
  "non-resident-bihari",
  "bali-umar",
  "gaban",
  "ibnebatuti",
  "dark-horse",
  "rooh",
  "bahut-door-kitna-door-hota-hai",
  "aako-baako",
  "atomic-habits",
  "chaurasi",
  "10",
  "prem-kabootar",
]);

/* Existing English books that had incorrect language metadata in old Obsidian files. */
const ENGLISH_SLUGS = new Set([
  "raavan-enemy-of-aryavarta",
  "scion-of-ishvaku",
  "sita-warrior-of-mithila",
  "murder-on-the-orient-express",
]);

/* Books whose upstream cover is a placeholder ("Cover to be revealed") so the
   engraved blank-book fallback is rendered instead. */
const BLANK_COVER_SLUGS = new Set([
  "humans",
]);

const NOISE_DESC_PATTERNS = [
  /^Genre::/i,
  /^Author:/i,
  /^👀\s*Next Assessment Date::/i,
  /^Readwise notes for /i,
];

function normalizeKey(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/^\(book\)\s*/i, "")
    .replace(/\s+/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function slugifyTitle(title) {
  const cleaned = String(title || "")
    .replace(/\s+/g, " ")
    .replace(/\([^)]*\)/g, " ")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/।.*$/u, "")
    .replace(/\/.*$/u, "")
    .trim();

  const latin = cleaned
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  if (latin) return latin;
  if (cleaned === "प्रेम कबूतर") return "prem-kabootar";
  if (cleaned === "दीवार में एक खिड़की रहती थी") return "deewar-mein-ek-khidki-rehti-thi";
  return encodeURIComponent(cleaned).toLowerCase().replace(/[^a-z0-9]+/g, "-");
}

function cleanAuthor(rawAuthor, fallbackAuthor = "") {
  const raw = String(rawAuthor || "").replace(/\s+/g, " ").trim();
  if (!raw || /^Format:/i.test(raw)) {
    return fallbackAuthor || "";
  }
  if (raw === raw.toUpperCase() && /^[A-Z\s.]+$/.test(raw) && fallbackAuthor) {
    return fallbackAuthor;
  }
  // Convert "Last, First" (single author) to "First Last"
  if (/^[^,]+,\s*[^,]+$/.test(raw) && !raw.includes(" and ")) {
    const [last, first] = raw.split(",").map((p) => p.trim());
    if (first && last && !/\s/.test(last)) {
      return `${first} ${last}`;
    }
  }
  return raw;
}

function cleanTitle(rawTitle, slug) {
  if (CLEAN_TITLE_OVERRIDES.has(slug)) {
    return CLEAN_TITLE_OVERRIDES.get(slug);
  }
  return String(rawTitle || "")
    .replace(/\s+/g, " ")
    .replace(/\s*\(Hindi Edition\)\s*$/i, "")
    .replace(/\s*\(Hindi\)\s*$/i, "")
    .trim();
}

function cleanDescription(raw) {
  const trimmed = String(raw || "").trim();
  if (!trimmed || NOISE_DESC_PATTERNS.some((p) => p.test(trimmed))) {
    return "";
  }
  return trimmed.replace(/^>\s*/, "").trim();
}

function extractInlineNotes(body) {
  const match = String(body || "").match(/^## Notes\s*\n+([\s\S]*)/m);
  if (!match) return [];
  const section = match[1].split(/\n## /)[0].trim();
  return section
    .split(/\n\s*\n/)
    .map((block) => block.replace(/^>\s*/gm, "").replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

function parseFrontmatter(raw) {
  const m = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) return { fm: {}, body: raw };
  const fm = {};
  let currentKey = null;
  for (const line of m[1].split("\n")) {
    const kv = line.match(/^([a-zA-Z0-9_]+):\s*(.*)$/);
    if (kv) {
      currentKey = kv[1];
      let val = kv[2].trim();
      if (val === "[]") {
        fm[currentKey] = [];
      } else if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        fm[currentKey] = val.slice(1, -1);
      } else {
        fm[currentKey] = val;
      }
    } else if (currentKey && line.trim().startsWith("- ")) {
      if (!Array.isArray(fm[currentKey])) fm[currentKey] = [];
      fm[currentKey].push(line.trim().slice(2).replace(/^["']|["']$/g, ""));
    }
  }
  return { fm, body: m[2] };
}

function toIstIsoDate(iso) {
  if (!iso) return null;
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "Asia/Kolkata",
  }).formatToParts(new Date(iso));
  const get = (t) => parts.find((p) => p.type === t)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function formatLabel(rawFormat) {
  if (!rawFormat) return null;
  const map = {
    paperback: "Paperback",
    hardback: "Hardback",
    ebook: "Ebook",
    audiobook: "Audiobook",
    cd_audio: "Audiobook",
  };
  return map[String(rawFormat).toLowerCase()] ?? null;
}

function inferLanguage(slug, rawTitle, mdLanguage) {
  if (ENGLISH_SLUGS.has(slug)) return "english";
  if (HINDI_SLUGS.has(slug)) return "hindi";
  if (DEVANAGARI_RE.test(rawTitle) || /\(hindi(?:\s+edition)?\)/i.test(rawTitle)) {
    return "hindi";
  }
  if (String(mdLanguage || "").toLowerCase() === "hindi") return "hindi";
  return "english";
}

function isUsableCoverUrl(url) {
  if (!url || typeof url !== "string") return false;
  if (url.endsWith("/none-none")) return false;
  return /^https?:\/\//i.test(url);
}

async function loadExistingMarkdownBooks() {
  if (!existsSync(booksDir)) return [];
  const files = (await readdir(booksDir)).filter((f) => f.endsWith(".md")).sort();
  const records = [];
  for (const file of files) {
    const raw = await readFile(path.join(booksDir, file), "utf8");
    const { fm, body } = parseFrontmatter(raw);
    const cover = body.match(/!\[[^\]]*\]\(([^)]+)\)/)?.[1] ?? "";
    records.push({
      slug: file.replace(/\.md$/, ""),
      title: String(fm.title || ""),
      author: String(fm.author || ""),
      language: String(fm.language || ""),
      genres: Array.isArray(fm.genres) ? fm.genres : [],
      publishedYear: String(fm.published_year || ""),
      publisher: String(fm.publisher || ""),
      isbn13: String(fm.isbn13 || ""),
      isbn10: String(fm.isbn10 || ""),
      openlibraryUrl: String(fm.openlibrary_url || ""),
      description: cleanDescription(fm.description || ""),
      inlineNotes: extractInlineNotes(body),
      cover,
    });
  }
  return records;
}

function matchExistingBook(snapBook, mdBooks) {
  const key = normalizeKey(snapBook.title);
  for (const [pattern, slug] of SNAPSHOT_TITLE_TO_SLUG.entries()) {
    if (key === pattern || key.startsWith(`${pattern} `)) {
      const hit = mdBooks.find((m) => m.slug === slug);
      if (hit) return hit;
    }
  }
  if (snapBook.isbn) {
    const byIsbn = mdBooks.find(
      (m) => m.isbn13 === snapBook.isbn || m.isbn10 === snapBook.isbn,
    );
    if (byIsbn) return byIsbn;
  }
  const strippedSnap = normalizeKey(
    String(snapBook.title || "")
      .replace(/\([^)]*\)/g, " ")
      .replace(/\[[^\]]*\]/g, " "),
  );
  return (
    mdBooks.find((m) => {
      const mk = normalizeKey(m.title);
      return mk === key || mk === strippedSnap || strippedSnap.includes(mk) || mk.includes(strippedSnap);
    }) ?? null
  );
}

async function downloadAndOptimizeCover(slug, candidateUrls, sharp) {
  const platePath = path.join(coversDir, `${slug}.webp`);
  const thumbPath = path.join(thumbsDir, `${slug}.webp`);

  if (existsSync(platePath) && existsSync(thumbPath)) {
    return {
      cover: `/covers/${slug}.webp`,
      thumb: `/covers/thumb/${slug}.webp`,
    };
  }

  for (const url of candidateUrls) {
    if (!isUsableCoverUrl(url)) continue;
    try {
      const response = await fetch(url, {
        redirect: "follow",
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) continue;
      const contentType = response.headers.get("content-type") || "";
      if (!contentType.startsWith("image/") && !contentType.includes("octet-stream")) continue;
      const buffer = Buffer.from(await response.arrayBuffer());
      if (buffer.length < 400) continue;

      await sharp(buffer)
        .resize({ width: 260, withoutEnlargement: true })
        .webp({ quality: 76, effort: 5 })
        .toFile(platePath);

      await sharp(buffer)
        .resize({
          width: 64,
          height: 96,
          fit: "contain",
          background: { r: 0, g: 0, b: 0, alpha: 0 },
        })
        .webp({ quality: 72, effort: 5 })
        .toFile(thumbPath);

      return {
        cover: `/covers/${slug}.webp`,
        thumb: `/covers/thumb/${slug}.webp`,
      };
    } catch {
      // Try next candidate cover URL
    }
  }
  return { cover: null, thumb: null };
}

async function main() {
  const args = process.argv.slice(2);
  const inputIdx = args.indexOf("--input");
  const inputPath =
    (inputIdx !== -1 ? args[inputIdx + 1] : null) ||
    process.env.LIBRARY_SNAPSHOT_PATH;
  const downloadCovers = args.includes("--download-covers");

  if (!inputPath) {
    console.error(
      "Usage: node scripts/library-refresh.mjs --input <snapshot.json> [--download-covers]",
    );
    process.exit(1);
  }

  const snapshot = JSON.parse(await readFile(inputPath, "utf8"));
  const mdBooks = await loadExistingMarkdownBooks();

  let sharp = null;
  if (downloadCovers) {
    sharp = (await import("sharp")).default;
    await mkdir(thumbsDir, { recursive: true });
  }

  // Pick the most recently started currently_reading entry (older ones are stale).
  const currentlyReading = (snapshot.books || [])
    .filter((b) => b.status === "currently_reading")
    .sort(
      (a, b) =>
        new Date(b.started_reading_at || 0).getTime() -
        new Date(a.started_reading_at || 0).getTime(),
    );

  let currentBook = null;
  if (currentlyReading.length > 0) {
    const raw = currentlyReading[0];
    const slug = slugifyTitle(raw.title);
    let coverPaths = {
      cover: existsSync(path.join(coversDir, `${slug}.webp`))
        ? `/covers/${slug}.webp`
        : null,
      thumb: existsSync(path.join(thumbsDir, `${slug}.webp`))
        ? `/covers/thumb/${slug}.webp`
        : null,
    };
    if (downloadCovers) {
      coverPaths = await downloadAndOptimizeCover(slug, [raw.cover_url], sharp);
    }
    currentBook = {
      slug,
      title: String(raw.title || "").replace(/\s+/g, " ").trim(),
      author: cleanAuthor(raw.author),
      startedAt: raw.started_reading_at || null,
      startedDateIso: toIstIsoDate(raw.started_reading_at),
      progress:
        typeof raw.progress === "number" && Number.isFinite(raw.progress)
          ? Math.round(raw.progress * 100)
          : null,
      pages: typeof raw.pages === "number" ? raw.pages : null,
      format: formatLabel(raw.format),
      language: inferLanguage(slug, raw.title, ""),
      cover: coverPaths.cover,
    };
  }

  const finishedRaw = (snapshot.books || [])
    .filter((b) => b.status === "finished")
    .sort(
      (a, b) =>
        new Date(b.finished_reading_at || 0).getTime() -
          new Date(a.finished_reading_at || 0).getTime() ||
        String(a.title || "").localeCompare(String(b.title || ""), "en"),
    );

  const usedSlugs = new Set();
  const matchedMdSlugs = new Set();
  const books = [];

  for (const raw of finishedRaw) {
    const md = matchExistingBook(raw, mdBooks);
    let slug = md?.slug || slugifyTitle(raw.title);
    if (usedSlugs.has(slug)) {
      let n = 2;
      while (usedSlugs.has(`${slug}-${n}`)) n += 1;
      slug = `${slug}-${n}`;
    }
    usedSlugs.add(slug);
    if (md) matchedMdSlugs.add(md.slug);

    const title = cleanTitle(raw.title, slug);
    const author = cleanAuthor(raw.author, md?.author || "");
    const language = inferLanguage(slug, raw.title, md?.language || "");

    let coverPaths = { cover: null, thumb: null };
    if (!BLANK_COVER_SLUGS.has(slug)) {
      const candidateCoverUrls = [];
      // Prefer existing Goodreads/Amazon cover when bookwise URL is absent or broken,
      // and check bookwise URL first when present (valid, higher quality).
      if (isUsableCoverUrl(raw.cover_url)) candidateCoverUrls.push(raw.cover_url);
      if (md && isUsableCoverUrl(md.cover)) candidateCoverUrls.push(md.cover);

      coverPaths = {
        cover: existsSync(path.join(coversDir, `${slug}.webp`))
          ? `/covers/${slug}.webp`
          : null,
        thumb: existsSync(path.join(thumbsDir, `${slug}.webp`))
          ? `/covers/thumb/${slug}.webp`
          : null,
      };
      if (downloadCovers && candidateCoverUrls.length > 0) {
        coverPaths = await downloadAndOptimizeCover(slug, candidateCoverUrls, sharp);
      }
    }

    const isbn13 =
      (raw.isbn && String(raw.isbn).length === 13 ? String(raw.isbn) : "") ||
      md?.isbn13 ||
      "";
    const isbn10 =
      (raw.isbn && String(raw.isbn).length === 10 ? String(raw.isbn) : "") ||
      md?.isbn10 ||
      "";

    const record = {
      slug,
      title,
      author,
      finishedAt: raw.finished_reading_at,
      finishedDateIso: toIstIsoDate(raw.finished_reading_at),
      rating: typeof raw.rating === "number" ? Math.round(raw.rating) : null,
      pages: typeof raw.pages === "number" && raw.pages > 10 ? raw.pages : null,
      format: formatLabel(raw.format),
      language,
      cover: coverPaths.cover,
      thumb: coverPaths.thumb,
    };

    if (md?.genres?.length) record.genres = md.genres;
    if (md?.publishedYear) record.publishedYear = md.publishedYear;
    if (md?.publisher) record.publisher = md.publisher;
    if (isbn13) record.isbn13 = isbn13;
    if (isbn10) record.isbn10 = isbn10;
    if (md?.openlibraryUrl) record.openlibraryUrl = md.openlibraryUrl;
    if (md?.description) record.description = md.description;
    if (md?.inlineNotes?.length) record.inlineNotes = md.inlineNotes;

    books.push(record);
  }

  const removedBookSlugs = mdBooks
    .filter((m) => !matchedMdSlugs.has(m.slug))
    .map((m) => m.slug)
    .sort();

  const output = {
    exported: snapshot.exported || new Date().toISOString().slice(0, 10),
    currentBook,
    books,
  };

  await writeFile(outputJsonPath, `${JSON.stringify(output, null, 2)}\n`, "utf8");

  const withCovers = books.filter((b) => b.cover).length;
  const englishCount = books.filter((b) => b.language === "english").length;
  const hindiCount = books.filter((b) => b.language === "hindi").length;
  console.log(
    JSON.stringify(
      {
        ok: true,
        exported: output.exported,
        currentBook: currentBook?.title,
        finishedCount: books.length,
        englishCount,
        hindiCount,
        withCovers,
        withoutCovers: books.length - withCovers,
        removedMdCount: removedBookSlugs.length,
        removedBookSlugs,
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

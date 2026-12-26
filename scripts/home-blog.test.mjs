import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { pickFeaturedPost } from "../src/utils/featuredPost.ts";
import { formatDisplayDate } from "../src/utils/date.ts";

const rootDir = process.cwd();
const distDir = join(rootDir, "dist");

const stripTags = (html) =>
  html
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&rsquo;/g, "'")
    .replace(/&ldquo;/g, '"')
    .replace(/&rdquo;/g, '"')
    .replace(/&rarr;/g, "→")
    .replace(/&larr;/g, "←")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const DISPLAY_DATE_RE = /^\d{2} [A-Z][a-z]{2} \d{4}$/;

test("pickFeaturedPost picks explicit featured: true post over newer posts, else newest", () => {
  const olderFeatured = {
    slug: "older-featured",
    date: new Date("2026-08-07"),
    featured: true,
  };
  const newerRegular = {
    slug: "newer-regular",
    date: new Date("2026-12-14"),
  };
  const oldestRegular = {
    slug: "oldest-regular",
    date: new Date("2021-06-03"),
  };

  assert.equal(
    pickFeaturedPost([newerRegular, olderFeatured, oldestRegular])?.slug,
    "older-featured",
    "When a post has featured: true, it must lead even when newer posts exist",
  );

  assert.equal(
    pickFeaturedPost([oldestRegular, newerRegular])?.slug,
    "newer-regular",
    "When no post has featured: true, the newest post must lead",
  );

  assert.equal(pickFeaturedPost([]), null);
});

test("formatDisplayDate always produces DD Mon YYYY", () => {
  assert.match(formatDisplayDate("2026-08-07"), DISPLAY_DATE_RE);
  assert.equal(formatDisplayDate("2026-08-07"), "07 Aug 2026");
  assert.equal(formatDisplayDate("2026-09-01"), "01 Sep 2026");
  assert.equal(formatDisplayDate("2025-04-18"), "18 Apr 2025");
});

test("Home page has approved headline, vulture artwork, featured essay, clean dates, and no middot or em-dash separators", async () => {
  const html = await readFile(join(distDir, "index.html"), "utf8");
  const mainMatch = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  assert.ok(mainMatch, "Expected <main> in dist/index.html");
  const mainHtml = mainMatch[1];
  const mainText = stripTags(mainHtml);

  const h1Match = mainHtml.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
  assert.ok(h1Match, "Expected <h1> on Home");
  assert.equal(
    stripTags(h1Match[1]),
    "I build thoughtful product surfaces and document nature up close, one frame at a time.",
  );

  assert.ok(
    mainHtml.includes("/artwork/vulture-dark-red.svg") &&
      mainHtml.includes("/artwork/vulture-light-red.svg"),
    "Home hero must reference both pink-red vulture artwork SVGs",
  );
  assert.ok(
    !/<link\b[^>]*vulture-(?:light|dark)-red\.svg[^>]*prefers-color-scheme/i.test(html),
    "Home must not preload vulture SVGs via prefers-color-scheme media queries (must respect saved theme)",
  );
  assert.ok(!mainHtml.includes("doop.design"), "Home must never reference external doop.design assets");

  assert.ok(mainText.includes("From the contact sheet"), "Home must include contact sheet section");
  assert.ok(mainText.includes("Open the gallery"), "Home must include 'Open the gallery' CTA");
  assert.ok(mainText.includes("Latest notes"), "Home must include 'Latest notes' section");
  assert.ok(mainText.includes("Featured essay"), "Home must show 'Featured essay' label");
  assert.ok(
    mainText.includes("Building Quality-Gated AI Code Review Loops"),
    "Home must feature the post marked featured: true",
  );
  assert.ok(mainText.includes("All notes"), "Home must include 'All notes' CTA");
  assert.ok(mainText.includes("Library"), "Home must include 'Library' section");
  assert.ok(mainText.includes("Open library"), "Home must include 'Open library' CTA");

  // Plate book must not duplicate as a row in the Home Library index list
  const plateTitleMatch = mainHtml.match(
    /<h3\b[^>]*class=["'][^"']*\bhome-book-plate__title\b[^"']*["'][^>]*>([\s\S]*?)<\/h3>/i,
  );
  const rowTitleMatches = [
    ...mainHtml.matchAll(
      /<h3\b[^>]*class=["'][^"']*\bhome-library-row__title\b[^"']*["'][^>]*>([\s\S]*?)<\/h3>/gi,
    ),
  ].map((m) => stripTags(m[1]));
  assert.ok(plateTitleMatch, "Home Library plate must render a book title");
  assert.equal(rowTitleMatches.length, 5, "Home Library index must render 5 rows");
  assert.ok(
    !rowTitleMatches.includes(stripTags(plateTitleMatch[1])),
    `Home Library plate book '${stripTags(plateTitleMatch[1])}' must not duplicate in the index list`,
  );

  assert.ok(!mainText.includes("·"), "Home must not contain '·' separators");
  assert.ok(!mainText.includes("—"), "Home must not contain em dashes");
  assert.ok(!/2026\s*·\s*Week/i.test(mainText), "Home weekly titles must not use '2026 · Week'");
  assert.match(mainText, /\bWeek 51, 2026\b/, "Home must render weekly titles as 'Week NN, YYYY'");

  const times = [...mainHtml.matchAll(/<time\b[^>]*>([\s\S]*?)<\/time>/gi)].map((m) =>
    stripTags(m[1]),
  );
  assert.ok(times.length >= 6, `Expected at least 6 formatted dates on Home, found ${times.length}`);
  for (const label of times) {
    assert.match(label, DISPLAY_DATE_RE, `Home date '${label}' must match DD Mon YYYY`);
  }
});

test("Blog list has filters, featured essay under All only, 'Show all notes', clean weekly titles, and DD Mon YYYY dates", async () => {
  const html = await readFile(join(distDir, "blog.html"), "utf8");
  const mainMatch = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  assert.ok(mainMatch, "Expected <main> in dist/blog.html");
  const mainHtml = mainMatch[1];
  const mainText = stripTags(mainHtml);

  // Real ?category= links for all four filters
  assert.match(mainHtml, /href=["']\/blog["'][^>]*data-blog-filter=["']all["']|data-blog-filter=["']all["'][^>]*href=["']\/blog["']/i);
  for (const cat of ["blog", "reading", "newsletter"]) {
    assert.match(
      mainHtml,
      new RegExp(`href=["']/blog\\?category=${cat}["']`, "i"),
      `Filter link for ${cat} must be a real ?category=${cat} link`,
    );
  }

  // No second search link inside blog filters (decided 24 Dec 2026)
  const filterBarMatch = mainHtml.match(/<div\b[^>]*class=["'][^"']*\bblog-filters\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
  assert.ok(filterBarMatch, "Expected .blog-filters bar on /blog");
  assert.ok(
    !/href=["']\/search["']/i.test(filterBarMatch[1]),
    "Blog filter bar must not include a second Search link",
  );

  // Featured essay block with data-blog-featured so filters hide it outside All
  assert.match(mainHtml, /data-blog-featured\b/i, "Blog list must mark featured essay with data-blog-featured");
  assert.ok(mainText.includes("Featured essay"), "Blog list must label the featured essay");
  assert.ok(
    mainText.includes("Building Quality-Gated AI Code Review Loops"),
    "Featured essay on /blog must be the post marked featured: true",
  );

  // Empty filter state CTA wording
  assert.ok(mainText.includes("Show all notes"), "Blog empty filter state must include 'Show all notes'");

  // Weekly titles formatted as "Week NN, YYYY" with no "·"
  assert.ok(!/2026\s*·\s*Week/i.test(mainText), "Blog list must not contain '2026 · Week' titles");
  assert.match(mainText, /\bWeek 51, 2026\b/, "Blog list must display 'Week 51, 2026'");
  assert.match(mainText, /\bWeek 46, 2026\b/, "Blog list must display 'Week 46, 2026'");

  // All <time> elements in /blog match DD Mon YYYY
  const times = [...mainHtml.matchAll(/<time\b[^>]*>([\s\S]*?)<\/time>/gi)].map((m) =>
    stripTags(m[1]),
  );
  assert.ok(times.length >= 10, `Expected at least 10 dates on /blog, found ${times.length}`);
  for (const label of times) {
    assert.match(label, DISPLAY_DATE_RE, `Blog list date '${label}' must match DD Mon YYYY`);
  }

  // Title glide hook on list links
  assert.match(
    mainHtml,
    /data-post-title-slug=["']building-quality-gated-ai-code-review-loops["']/i,
    "Blog list links must carry data-post-title-slug for title glide",
  );
});

test("Blog post has 660px prose column, dark sideways-scrolling code, table scroll cue, diagram zoom dialog, 'All notes' link, and title glide hook", async () => {
  const postPath = join(distDir, "blog", "building-quality-gated-ai-code-review-loops.html");
  assert.ok(existsSync(postPath), "Expected built blog post HTML");
  const html = await readFile(postPath, "utf8");
  const mainMatch = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  assert.ok(mainMatch, "Expected <main> in post HTML");
  const mainHtml = mainMatch[1];
  const mainText = stripTags(mainHtml);

  assert.match(
    mainHtml,
    /<h1\b[^>]*data-post-title-slug=["']building-quality-gated-ai-code-review-loops["']/i,
    "Post <h1> must carry data-post-title-slug for title glide",
  );

  // Code blocks scroll sideways (no inline pre-wrap from Shiki) and stay dark (#011627)
  const preTags = mainHtml.match(/<pre\b[^>]*>/gi) ?? [];
  assert.ok(preTags.length >= 3, "Expected code blocks in AI review post");
  for (const pre of preTags) {
    assert.ok(!/white-space:\s*pre-wrap/i.test(pre), `Code block must scroll sideways, not pre-wrap: ${pre}`);
    assert.match(pre, /#011627/i, `Code block must use dark Night Owl background: ${pre}`);
  }

  // Table scroll cue present in static markup
  assert.match(mainHtml, /table-scroll-wrap/i, "Post tables must be wrapped in .table-scroll-wrap");
  assert.match(mainHtml, /Scroll sideways/i, "Post tables must include 'Scroll sideways' cue");

  // Diagram zoom dialog & no-JS hidden zoom button with magnifier icon present
  assert.match(mainHtml, /<dialog\b[^>]*data-diagram-lightbox\b/i, "Post must include diagram zoom dialog");
  assert.match(
    mainHtml,
    /<button\b[^>]*data-diagram-zoom-trigger\b[^>]*\bhidden\b[^>]*>[\s\S]*?<svg\b/i,
    "Diagram zoom button must be hidden in static HTML (no-JS safe) and include magnifier SVG",
  );

  // Back link wording
  assert.match(
    mainHtml,
    /<a\b[^>]*href=["']\/blog["'][^>]*>[\s\S]*?All notes[\s\S]*?<\/a>/i,
    "Post footer must include 'All notes' link back to /blog",
  );

  // Dates on post match DD Mon YYYY
  const times = [...mainHtml.matchAll(/<time\b[^>]*>([\s\S]*?)<\/time>/gi)].map((m) =>
    stripTags(m[1]),
  );
  assert.ok(times.length >= 1, "Expected publish date <time> on post");
  for (const label of times) {
    assert.match(label, DISPLAY_DATE_RE, `Post date '${label}' must match DD Mon YYYY`);
  }

  assert.ok(!mainText.includes("·"), "Post chrome must not contain '·' separators");
});

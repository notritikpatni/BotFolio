import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";

const rootDir = process.cwd();
const distDir = join(rootDir, "dist");

const stripTags = (html) =>
  html
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&rsquo;|&#39;/g, "'")
    .replace(/&ldquo;|&rdquo;|&quot;/g, '"')
    .replace(/&rarr;/g, "→")
    .replace(/&darr;/g, "↓")
    .replace(/&copy;/g, "©")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const assertA11yBasics = (route, html) => {
  const mainCount = (html.match(/<main\b/gi) ?? []).length;
  assert.equal(mainCount, 1, `${route}: expected exactly one <main>, found ${mainCount}`);

  const h1Count = (html.match(/<h1\b/gi) ?? []).length;
  assert.equal(h1Count, 1, `${route}: expected exactly one <h1>, found ${h1Count}`);

  for (const tag of html.match(/<img\b[^>]*>/gi) ?? []) {
    assert.match(tag, /\balt=/i, `${route}: <img> missing alt attribute: ${tag}`);
  }

  for (const match of html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/gi)) {
    const attrs = match[1];
    const text = stripTags(match[2]);
    const hasName =
      /\baria-label=/i.test(attrs) ||
      /\baria-labelledby=/i.test(attrs) ||
      text.length > 0;
    assert.ok(hasName, `${route}: button missing accessible name`);
  }

  const ids = new Set();
  for (const match of html.matchAll(/\bid=["']([^"']+)["']/gi)) {
    const id = match[1];
    assert.ok(!ids.has(id), `${route}: duplicate id "${id}"`);
    ids.add(id);
  }

  for (const match of html.matchAll(
    /\baria-(?:labelledby|describedby|controls|owns|flowto|errormessage)=["']([^"']+)["']/gi,
  )) {
    for (const id of match[1].split(/\s+/)) {
      if (id) {
        assert.ok(ids.has(id), `${route}: aria reference "${id}" does not resolve`);
      }
    }
  }
};

const EM_DASH = "\u2014";
const PHONE_RE = new RegExp(["t", "e", "l:"].join("") + "|\\x2b91|\\b\\d{10}\\b", "i");
const DATE_RE = /^\d{2} [A-Z][a-z]{2} \d{4}$/;

const assertCopyHygiene = (route, text, rawHtml) => {
  assert.ok(!text.includes(EM_DASH), `${route}: copy must not contain em dashes`);
  assert.ok(!text.includes("\u00b7"), `${route}: copy must not contain middot separators`);
  assert.doesNotMatch(text, /\bopen to work\b/i, `${route}: must not contain 'open to work'`);
  assert.doesNotMatch(rawHtml, PHONE_RE, `${route}: must not contain phone numbers`);
  assert.doesNotMatch(rawHtml, /doop\.design/i, `${route}: must not reference doop.design CDN`);

  const emails = rawHtml.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi) ?? [];
  for (const email of emails) {
    assert.equal(
      email.toLowerCase(),
      "hi@ritikpatni.me",
      `${route}: unexpected email address ${email}`,
    );
  }
};

const extractSection = (html, id) => {
  const re = new RegExp(
    `<section\\b[^>]*id=["']${id}["'][^>]*>([\\s\\S]*?)<\\/section>`,
    "i",
  );
  return html.match(re)?.[1] ?? "";
};

const extractTileTitles = (sectionHtml) =>
  [...sectionHtml.matchAll(/<h3\b[^>]*class=["'][^"']*tile-title[^"']*["'][^>]*>([\s\S]*?)<\/h3>/gi)].map(
    (m) => stripTags(m[1]),
  );

const extractTileDates = (sectionHtml) =>
  [...sectionHtml.matchAll(/<span\b[^>]*class=["'][^"']*tile-date[^"']*["'][^>]*>([\s\S]*?)<\/span>/gi)].map(
    (m) => stripTags(m[1]),
  );

test("/photography renders newest-first gallery, undated hawk-eagles last in Birds, lazy manifest, lightbox, and Instagram CTA", async () => {
  const photoPath = join(distDir, "photography.html");
  assert.ok(existsSync(photoPath), "Expected built dist/photography.html");
  const html = await readFile(photoPath, "utf8");
  const mainHtml = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] ?? "";
  const footerHtml = html.match(/<footer\b[^>]*>([\s\S]*?)<\/footer>/i)?.[1] ?? "";
  const mainText = stripTags(mainHtml);

  assert.match(mainHtml, /<h1\b[^>]*>\s*Gallery\s*<\/h1>/i, "/photography must have h1 Gallery");
  assert.ok(
    mainText.includes("Field notes in frames. Wildlife, birds, and macro studies from recent sessions."),
    "/photography must include approved lead",
  );
  assert.ok(mainText.includes("30 frames"), "/photography must show 30 frames total");
  assert.ok(mainText.includes("Newest first"), "/photography must label order 'Newest first'");

  // Instagram CTA
  assert.ok(
    mainText.includes("More photos on Instagram"),
    "/photography must include 'More photos on Instagram' CTA",
  );
  assert.match(
    mainHtml,
    /href=["']https:\/\/www\.instagram\.com\/ritikpatni_\/["']/i,
    "/photography Instagram CTA must link to https://www.instagram.com/ritikpatni_/",
  );

  // Compact footer
  assert.ok(
    !footerHtml.includes("band-contact__upper"),
    "/photography footer must use compact variant",
  );

  // Lazy-loaded gallery manifest (not inlined in HTML)
  assert.ok(
    !html.includes('id="photographyGalleryData"'),
    "/photography HTML must not inline full lightbox JSON payload",
  );
  const manifestPath = join(distDir, "photography", "manifest.json");
  assert.ok(existsSync(manifestPath), "Expected built dist/photography/manifest.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  assert.equal(manifest.length, 30, "manifest.json must contain all 30 frames");

  // Birds order: newest first, three undated hawk-eagle photos last
  const birdsHtml = extractSection(mainHtml, "birds");
  const birdsTitles = extractTileTitles(birdsHtml);
  const birdsDates = extractTileDates(birdsHtml);
  assert.equal(birdsTitles.length, 16, "Birds section must render 16 tiles");
  assert.equal(birdsTitles[0], "Flamingo in Flight", "Birds must lead with Flamingo in Flight (28 Feb 2026)");
  assert.equal(birdsDates.length, 13, "Birds must show 13 dated labels (3 undated hawk-eagles omitted)");
  for (const label of birdsDates) {
    assert.match(label, DATE_RE, `Birds date "${label}" must match DD Mon YYYY`);
  }
  const lastThreeBirds = birdsTitles.slice(-3);
  for (const title of lastThreeBirds) {
    assert.match(
      title,
      /^Changeable Hawk-Eagle:/,
      `Expected undated Changeable Hawk-Eagle photo among last 3 in Birds, got "${title}"`,
    );
  }

  // Verify manifest order matches Birds newest-first with undated last
  const birdsManifest = manifest.filter((item) => item.category === "Birds");
  assert.equal(birdsManifest.length, 16);
  assert.equal(birdsManifest[0].slug, "flamingo-flight");
  for (const item of birdsManifest.slice(-3)) {
    assert.equal(item.date, "", `Expected undated hawk-eagle at end of Birds manifest, got ${item.slug}`);
  }
  for (let i = 1; i < birdsManifest.length - 3; i += 1) {
    assert.ok(
      birdsManifest[i - 1].date >= birdsManifest[i].date,
      `Birds manifest out of newest-first order: ${birdsManifest[i - 1].date} before ${birdsManifest[i].date}`,
    );
  }

  // Wildlife order: newest first
  const wildlifeHtml = extractSection(mainHtml, "wildlife");
  const wildlifeTitles = extractTileTitles(wildlifeHtml);
  const wildlifeDates = extractTileDates(wildlifeHtml);
  assert.equal(wildlifeTitles.length, 13, "Wildlife section must render 13 tiles");
  assert.equal(wildlifeDates.length, 13, "All 13 Wildlife tiles have dates");
  for (const label of wildlifeDates) {
    assert.match(label, DATE_RE, `Wildlife date "${label}" must match DD Mon YYYY`);
  }
  const wildlifeManifest = manifest.filter((item) => item.category === "Wildlife");
  assert.equal(wildlifeManifest[0].date, "2026-10-03");
  for (let i = 1; i < wildlifeManifest.length; i += 1) {
    assert.ok(
      wildlifeManifest[i - 1].date >= wildlifeManifest[i].date,
      `Wildlife manifest out of newest-first order: ${wildlifeManifest[i - 1].date} before ${wildlifeManifest[i].date}`,
    );
  }

  // Macro section
  const macroHtml = extractSection(mainHtml, "macro");
  const macroTitles = extractTileTitles(macroHtml);
  assert.deepEqual(macroTitles, ["Shield Bug on Yellow"]);

  // Lightbox dialog + keyboard controls + autofocus Close + live status not hidden
  assert.match(mainHtml, /<dialog\b[^>]*data-gallery-dialog/i, "Lightbox <dialog> must exist");
  assert.match(mainHtml, /data-gallery-close[^>]*autofocus|autofocus[^>]*data-gallery-close/i, "Lightbox close button must have autofocus");
  assert.match(mainHtml, /data-gallery-prev/i, "Lightbox must have previous button");
  assert.match(mainHtml, /data-gallery-next/i, "Lightbox must have next button");
  assert.match(mainHtml, /data-gallery-metadata-toggle/i, "Lightbox must have metadata toggle");
  assert.ok(!mainHtml.includes("data-tooltip="), "/photography must not leave unused data-tooltip attributes");
  const statusTag = mainHtml.match(/<p\b[^>]*data-gallery-status[^>]*>/i)?.[0] ?? "";
  assert.ok(statusTag && !/(?:^|\s)hidden(?:\s|=|>|\/)/i.test(statusTag), "Lightbox live status element must not carry hidden");

  // Valid HTML5: tile buttons contain phrasing content only (no <div> or <h3> inside <button>)
  for (const match of mainHtml.matchAll(/<button\b[^>]*class=["'][^"']*shot-btn[^"']*["'][^>]*>([\s\S]*?)<\/button>/gi)) {
    assert.doesNotMatch(
      match[1],
      /<(?:div|h[1-6]|section|article|figure|p)\b/i,
      "Gallery tile <button> must contain phrasing content only",
    );
  }

  assertA11yBasics("/photography", html);
  assertCopyHygiene("/photography", mainText, html);
});

test("/coding renders approved headings, 4 engineering notes (no reading logs), 1 project, and 5 Elsewhere links", async () => {
  const codingPath = join(distDir, "coding.html");
  assert.ok(existsSync(codingPath), "Expected built dist/coding.html");
  const html = await readFile(codingPath, "utf8");
  const mainHtml = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] ?? "";
  const footerHtml = html.match(/<footer\b[^>]*>([\s\S]*?)<\/footer>/i)?.[1] ?? "";
  const mainText = stripTags(mainHtml);

  assert.match(mainHtml, /<h1\b[^>]*>\s*Coding\s*<\/h1>/i, "/coding must have h1 Coding");
  assert.ok(
    mainText.includes(
      "Product-minded frontend engineering, design systems, and practical notes from shipping and maintaining web products.",
    ),
    "/coding must include approved lead copy",
  );
  assert.match(mainHtml, /<h2\b[^>]*>\s*Writing\s*<\/h2>/i, "/coding must have h2 Writing");
  assert.match(mainHtml, /<h2\b[^>]*>\s*Projects\s*<\/h2>/i, "/coding must have h2 Projects");
  assert.match(mainHtml, /<h2\b[^>]*>\s*Elsewhere\s*<\/h2>/i, "/coding must have h2 Elsewhere");

  // Compact footer
  assert.ok(
    !footerHtml.includes("band-contact__upper"),
    "/coding footer must use compact variant",
  );

  // Writing column: exactly 4 engineering notes, zero reading logs
  const writingSection = mainHtml.match(
    /<section\b[^>]*aria-labelledby=["']col-writing["'][^>]*>([\s\S]*?)<\/section>/i,
  )?.[1] ?? "";
  assert.ok(writingSection, "/coding must have Writing section");
  const noteNames = [...writingSection.matchAll(/class=["'][^"']*entry-name[^"']*["'][^>]*>([\s\S]*?)<\/span>/gi)].map(
    (m) => stripTags(m[1]),
  );
  assert.deepEqual(noteNames, [
    "Building Quality-Gated AI Code Review Loops",
    "Custom Domains with Obsidian Publish",
    "TIL Using different language fonts when one font doesn't contain all the characters",
    "Array Splice Method also alters the original array",
  ]);
  assert.doesNotMatch(writingSection, /\bWeek\s+\d+,\s*\d{4}\b/i, "/coding Writing must not list reading logs");
  assert.ok(
    writingSection.includes("Configuring a custom domain with netlify.toml in the root directory."),
    "/coding must use approved Obsidian Publish summary",
  );
  assert.ok(
    writingSection.includes("Using different font files when one typeface lacks glyphs for a second language."),
    "/coding must use approved TIL fonts summary",
  );
  assert.ok(
    writingSection.includes("Array splice method will alter the actual array; clone it first when you need to keep the original."),
    "/coding must use approved Array Splice summary",
  );
  assert.match(writingSection, /href=["']\/blog["']/i, "Writing footer must link to /blog");
  assert.match(writingSection, /href=["']\/archive\?type=reading-list["']/i, "Writing footer must link to reading list archive");

  // Projects column: only Front-End-Web-Development-Resources
  const projectsSection = mainHtml.match(
    /<section\b[^>]*aria-labelledby=["']col-projects["'][^>]*>([\s\S]*?)<\/section>/i,
  )?.[1] ?? "";
  assert.ok(projectsSection, "/coding must have Projects section");
  const projectNames = [...projectsSection.matchAll(/class=["'][^"']*entry-name[^"']*["'][^>]*>([\s\S]*?)<\/span>/gi)].map(
    (m) => stripTags(m[1]),
  );
  assert.deepEqual(projectNames, ["Front-End-Web-Development-Resources"]);
  assert.ok(
    projectsSection.includes("5.1k+ GitHub stars, 700+ forks, 100+ contributors"),
    "/coding Projects must include approved GitHub stats line",
  );
  assert.match(projectsSection, /href=["']\/resume["']/i, "Projects footer must link to /resume");

  // Elsewhere column: 5 links (GitHub, CSSBattle, Uses, Bookmarks, Colophon)
  const elsewhereSection = mainHtml.match(
    /<section\b[^>]*aria-labelledby=["']col-elsewhere["'][^>]*>([\s\S]*?)<\/section>/i,
  )?.[1] ?? "";
  assert.ok(elsewhereSection, "/coding must have Elsewhere section");
  const elsewhereNames = [...elsewhereSection.matchAll(/class=["'][^"']*entry-name[^"']*["'][^>]*>([\s\S]*?)<\/span>/gi)].map(
    (m) => stripTags(m[1]),
  );
  assert.deepEqual(elsewhereNames, ["GitHub", "CSSBattle", "Uses", "Bookmarks", "Colophon"]);

  assertA11yBasics("/coding", html);
  assertCopyHygiene("/coding", mainText, html);
});

test("Gallery and lightbox press transforms are gated behind prefers-reduced-motion: no-preference and avoid transition: all", async () => {
  const astroDir = join(distDir, "_astro");
  const cssFiles = (await readdir(astroDir)).filter((f) => f.endsWith(".css"));
  const allCss = (
    await Promise.all(cssFiles.map((f) => readFile(join(astroDir, f), "utf8")))
  ).join("\n");

  assert.doesNotMatch(allCss, /transition\s*:\s*all\b/i, "Built CSS must not use transition: all");
  assert.match(
    allCss,
    /@media\s*\(\s*prefers-reduced-motion\s*:\s*no-preference\s*\)\s*\{[^}]*\.shot-btn:active[^{]*\{transform:scale\(\.?99\)/,
    "Gallery tile :active scale must be gated behind prefers-reduced-motion: no-preference",
  );
  assert.match(
    allCss,
    /@media\s*\(\s*prefers-reduced-motion\s*:\s*no-preference\s*\)\s*\{[^}]*\.lb-btn:active[^{]*\{transform:scale\(\.?97\)/,
    "Lightbox button :active scale must be gated behind prefers-reduced-motion: no-preference",
  );
  assert.match(
    allCss,
    /\.photography__lightbox-stage\{[^}]*grid-template:minmax\(0,1fr\)\/minmax\(0,1fr\)[^}]*container-type:size/,
    "Lightbox stage must constrain image box with minmax(0,1fr) grid-template and size container",
  );
  assert.match(
    allCss,
    /\.photography__lightbox-image,\.photography__lightbox-placeholder\{[^}]*inline-size:min\(var\(--lb-image-width,100cqi\),\s*100cqi,\s*(?:calc\()?100cqb\s*\*\s*var\(--lb-image-ratio,1\.5\)/,
    "Lightbox image and placeholder must share explicit fitted size from --lb-image-width and --lb-image-ratio",
  );
  assert.match(
    allCss,
    /\.photography__lightbox-error\{[^}]*max-block-size:calc\(100% - 16px\)[^}]*overflow-y:auto/,
    "Lightbox error panel must cap height to stage and scroll vertically",
  );
  assert.match(
    allCss,
    /\.photography__lightbox-error-title\{[^}]*font-family:var\(--font-mono\)/,
    "Lightbox error heading must use mono font per approved States frame",
  );
  assert.match(
    allCss,
    /\.photography__lightbox-error-btn\{[^}]*font-family:var\(--font-sans\)/,
    "Lightbox error buttons must use sans font per approved States frame",
  );
  assert.match(
    allCss,
    /\.col-head\s+\.col-title\{[^}]*font-family:var\(--font-mono\)/,
    "Coding section labels must outrank :root h2 with IBM Plex Mono",
  );
  assert.match(
    allCss,
    /\.photography__metadata-head\s+\.photography__metadata-title\{[^}]*font-family:var\(--font-mono\)/,
    "Metadata heading must outrank :root h3 with IBM Plex Mono",
  );
});

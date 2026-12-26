import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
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
    .replace(/&rsquo;/g, "'")
    .replace(/&ldquo;/g, '"')
    .replace(/&rdquo;/g, '"')
    .replace(/&rarr;/g, "→")
    .replace(/&larr;/g, "←")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const DISPLAY_DATE_RE = /^\d{2} [A-Z][a-z]{2} \d{4}$/;

const REMOVED_UNFINISHED_BOOK_SLUGS = [
  "a-dream-of-spring-a-song-of-ice-and-fire-7",
  "a-fine-balance",
  "big-magic",
  "black-box-thinking-why-some-people-never-learn-from-their-mistakes-but-some-do",
  "build-your-dream-network-forging-powerful-relationships-in-a-hyper-connected-world",
  "design-justice-community-led-practices-to-build-the-worlds-we-need",
  "don-t-overthink-it-make-easier-decisions-stop-second-guessing-and-bring-more-joy-to-your-life",
  "elon-musk-tesla-spacex-and-the-quest-for-a-fantastic-future",
  "essentialism-the-disciplined-pursuit-of-less",
  "from-third-world-to-first-the-singapore-story-1965-2000",
  "genghis-khan-and-the-making-of-the-modern-world",
  "house-of-earth-and-blood-crescent-city-1",
  "how-to-break-up-with-your-phone-the-30-day-plan-to-take-back-your-life",
  "leading-business-and-leadership-skills-from-the-iconic-football-manager",
  "make-time-how-to-focus-on-what-matters-every-day",
  "man-s-search-for-meaning",
  "moonwalking-with-einstein-the-art-and-science-of-remembering-everything",
  "outliers-the-story-of-success",
  "quiet",
  "rebecca",
  "weapons-of-math-destruction-how-big-data-increases-inequality-and-threatens-democracy",
  "why-we-sleep-unlocking-the-power-of-sleep-and-dreams",
];

async function loadLibraryData() {
  const dataPath = join(rootDir, "src/data/library.json");
  assert.ok(existsSync(dataPath), "Expected src/data/library.json");
  const raw = await readFile(dataPath, "utf8");
  return { raw, data: JSON.parse(raw) };
}

test("src/data/library.json matches snapshot finished count, has latest currently_reading, and no private/secret fields", async () => {
  const { raw, data } = await loadLibraryData();

  assert.ok(Array.isArray(data.books) && data.books.length > 0, "Expected finished books in library.json");
  const snapshotPath = process.env.LIBRARY_SNAPSHOT_PATH;
  if (snapshotPath && existsSync(snapshotPath)) {
    const snapshot = JSON.parse(await readFile(snapshotPath, "utf8"));
    const expectedFinished = (snapshot.books || []).filter((b) => b.status === "finished").length;
    assert.equal(
      data.books.length,
      expectedFinished,
      `Expected library.json finished count (${data.books.length}) to match snapshot (${expectedFinished})`,
    );
  }
  assert.equal(
    data.currentBook?.title,
    "दीवार में एक खिड़की रहती थी",
    "Current book must be the latest-started currently_reading entry",
  );
  assert.equal(data.currentBook?.author, "विनोद कुमार शुक्ल");
  assert.equal(data.currentBook?.progress, 78);

  const humans = data.books.find((b) => b.slug === "humans");
  assert.ok(humans, "Expected humans in library.json");
  assert.equal(humans.cover, null, "Humans must use blank-book fallback instead of placeholder cover");
  assert.equal(humans.thumb, null, "Humans thumb must be null when using blank-book fallback");

  // Privacy guard: no tokens, emails, private notes, reader ids, or host paths
  assert.doesNotMatch(
    raw,
    /\/root\/|@gmail|readwise_token|api_key|private_note|reader_id|user_id/i,
    "library.json must not contain tokens, host paths, emails, or private fields",
  );
});

test("IST finish date formatting avoids UTC day-early shift", async () => {
  const { formatIstDisplayDate, istIsoDate } = await import("../src/utils/date.ts");
  assert.equal(formatIstDisplayDate("2024-04-30T18:30:00Z"), "01 May 2024");
  assert.equal(formatIstDisplayDate("2024-05-01T18:30:00Z"), "02 May 2024");
  assert.equal(formatIstDisplayDate("2018-10-13T18:30:00Z"), "14 Oct 2018");
  assert.equal(formatIstDisplayDate("2023-12-30T18:30:00Z"), "31 Dec 2023");
  assert.equal(istIsoDate("2024-05-01T18:30:00Z"), "2024-05-02");
});

test("/library lists all finished books from library data, shows latest currently-reading book, IST dates, URL filters, and no stray separators", async () => {
  const { data } = await loadLibraryData();
  const expectedCount = data.books.length;
  const html = await readFile(join(distDir, "library.html"), "utf8");
  const mainMatch = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  assert.ok(mainMatch, "Expected <main> in dist/library.html");
  const mainHtml = mainMatch[1];
  const mainText = stripTags(mainHtml);

  // Listed finished count equals library data / snapshot count
  const bookRows = mainHtml.match(/<article\b[^>]*\bdata-book-row\b/gi) ?? [];
  assert.equal(
    bookRows.length,
    expectedCount,
    `Expected ${expectedCount} finished book rows on /library, found ${bookRows.length}`,
  );

  // Current book is the latest-started currently_reading entry
  assert.ok(mainText.includes("Currently reading"), "/library must label the active book 'Currently reading'");
  assert.ok(
    mainText.includes("दीवार में एक खिड़की रहती थी"),
    "/library must display the latest-started currently_reading book",
  );
  assert.ok(mainText.includes("विनोद कुमार शुक्ल"), "/library must display the current book author");
  assert.ok(mainText.includes("18 Dec 2026"), "/library must show current book start date in IST");
  assert.ok(mainText.includes("78%"), "/library must show current book progress");

  // IST finish dates (e.g., 2024-05-01T18:30:00Z -> 02 May 2024; 2018-10-13T18:30:00Z -> 14 Oct 2018)
  assert.ok(mainText.includes("02 May 2024"), "Most recent finished book date must format in Asia/Kolkata (02 May 2024)");
  assert.ok(mainText.includes("14 Oct 2018"), "The White Tiger finish date must format in Asia/Kolkata (14 Oct 2018)");

  // URL-backed filters for Language and Highlights
  assert.match(mainHtml, /href=["']\/library\?lang=en["']/i, "Missing /library?lang=en filter link");
  assert.match(mainHtml, /href=["']\/library\?lang=hi["']/i, "Missing /library?lang=hi filter link");
  assert.match(mainHtml, /href=["']\/library\?highlights=1["']/i, "Missing /library?highlights=1 filter link");

  // All <time> elements match DD Mon YYYY
  const times = [...mainHtml.matchAll(/<time\b[^>]*>([\s\S]*?)<\/time>/gi)].map((m) => stripTags(m[1]));
  assert.ok(
    times.length >= expectedCount,
    `Expected at least ${expectedCount} formatted dates on /library, found ${times.length}`,
  );
  for (const label of times) {
    assert.match(label, DISPLAY_DATE_RE, `Library date '${label}' must match DD Mon YYYY`);
  }

  assert.ok(!mainText.includes("·"), "/library must not contain '·' separators");
  const chromeAndBooksHtml = mainHtml.split('<section class="notes-section"')[0] ?? mainHtml;
  assert.ok(
    !stripTags(chromeAndBooksHtml).includes("—"),
    "/library chrome and book rows must not contain em dashes",
  );
});

test("Home Library plate uses the real currently-reading book from Library data", async () => {
  const html = await readFile(join(distDir, "index.html"), "utf8");
  const mainMatch = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  assert.ok(mainMatch, "Expected <main> in dist/index.html");
  const mainHtml = mainMatch[1];

  const plateMatch = mainHtml.match(/<article\b[^>]*class=["'][^"']*\bhome-book-plate\b[^"']*["'][^>]*>([\s\S]*?)<\/article>/i);
  assert.ok(plateMatch, "Expected .home-book-plate on Home");
  const plateText = stripTags(plateMatch[1]);
  assert.ok(plateText.includes("Currently reading"), "Home book plate must say 'Currently reading'");
  assert.ok(
    plateText.includes("दीवार में एक खिड़की रहती थी"),
    "Home book plate must display the currently-reading Hindi book",
  );
  assert.ok(plateText.includes("विनोद कुमार शुक्ल"), "Home book plate must display the author");

  // Books without publishedYear must not show finish year in the Home index meta
  const firstRowMatch = mainHtml.match(/<article\b[^>]*class=["'][^"']*\bhome-library-row\b[^"']*["'][^>]*>([\s\S]*?)<\/article>/i);
  assert.ok(firstRowMatch, "Expected .home-library-row on Home");
  const { data } = await loadLibraryData();
  const firstFinished = data.books[0];
  if (firstFinished && !firstFinished.publishedYear) {
    const finishYear = firstFinished.finishedDateIso.slice(0, 4);
    assert.ok(
      !stripTags(firstRowMatch[1]).includes(finishYear),
      `Home book row for '${firstFinished.title}' must omit finish year ${finishYear} when publishedYear is missing`,
    );
  }
});

test("Book pages format finish date in IST, show rating, cover-glide hook, and clean '>' from descriptions", async () => {
  const mermaidsPath = join(distDir, "library/books/when-we-believed-in-mermaids.html");
  assert.ok(existsSync(mermaidsPath), "Expected built book page for When We Believed in Mermaids");
  const mermaidsHtml = await readFile(mermaidsPath, "utf8");
  const mermaidsMain = mermaidsHtml.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] ?? "";
  const mermaidsText = stripTags(mermaidsMain);

  assert.ok(mermaidsText.includes("19 Oct 2021"), "Expected IST finish date 19 Oct 2021");
  assert.ok(mermaidsText.includes("3 out of 5"), "Expected rating '3 out of 5'");
  assert.match(mermaidsMain, /data-book-cover-slug=["']when-we-believed-in-mermaids["']/i);
  assert.ok(!mermaidsText.includes("·"), "Book page must not contain '·'");

  // Hindi title book page
  const hindiPath = join(distDir, "library/books/10.html");
  assert.ok(existsSync(hindiPath), "Expected built book page for 10वीं फेल (/library/books/10)");
  const hindiHtml = await readFile(hindiPath, "utf8");
  assert.ok(hindiHtml.includes("10वीं फेल"), "Expected Hindi title on /library/books/10");
  assert.ok(hindiHtml.includes('lang="hi"'), "Expected lang=\"hi\" on Hindi title");

  // Baaghi Ballia: no stray ">" prefix in description
  const baaghiPath = join(distDir, "library/books/baaghi-ballia.html");
  assert.ok(existsSync(baaghiPath), "Expected built book page for Baaghi Ballia");
  const baaghiMain = (await readFile(baaghiPath, "utf8")).match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] ?? "";
  const baaghiText = stripTags(baaghiMain);
  assert.ok(!baaghiText.includes(">पत्थर"), "Book description must not contain stray '>' prefix");
  assert.ok(baaghiText.includes("पत्थर तो हजारों ने मारे थे"), "Expected cleaned Hindi quote on Baaghi Ballia");
});

test("Highlight pages render without nested card and keep real-content highlights (including why-we-sleep)", async () => {
  const baaghiHlPath = join(distDir, "library/highlights/baaghi-ballia-2.html");
  assert.ok(existsSync(baaghiHlPath), "Expected built highlight page baaghi-ballia-2");
  const hlHtml = await readFile(baaghiHlPath, "utf8");
  const hlMain = hlHtml.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] ?? "";
  assert.ok(!hlMain.includes("slug__card"), "Highlight page must not nest quotes inside .slug__card");
  assert.ok(hlMain.includes("5 highlights"), "Highlight page must show accurate count (5 highlights)");

  // Highlight page with real content whose book was unfinished must remain
  const sleepHlPath = join(distDir, "library/highlights/why-we-sleep.html");
  assert.ok(existsSync(sleepHlPath), "Highlight page /library/highlights/why-we-sleep has real body text and must remain");
  const sleepHtml = await readFile(sleepHlPath, "utf8");
  assert.ok(sleepHtml.includes("16 highlights"), "Expected 16 highlights on why-we-sleep");
  assert.ok(
    !sleepHtml.includes("/library/books/why-we-sleep"),
    "why-we-sleep highlight must not link to a removed unfinished book URL",
  );
});

test("Every removed unfinished book URL redirects to /library and is not built as a book page", async () => {
  const redirectsPath = join(distDir, "_redirects");
  assert.ok(existsSync(redirectsPath), "Expected dist/_redirects for Cloudflare Pages redirects");
  const redirects = await readFile(redirectsPath, "utf8");

  for (const slug of REMOVED_UNFINISHED_BOOK_SLUGS) {
    assert.ok(
      !existsSync(join(distDir, "library/books", `${slug}.html`)),
      `Removed unfinished book /library/books/${slug} must not emit an HTML page`,
    );
    const re = new RegExp(`^/library/books/${slug.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s+/library\\s+301\\s*$`, "m");
    assert.match(
      redirects,
      re,
      `dist/_redirects must redirect /library/books/${slug} to /library with 301`,
    );
  }
});

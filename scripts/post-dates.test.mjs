import assert from "node:assert/strict";
import test from "node:test";
import { z } from "astro/zod";
import { isLaterUtcDay, updatedNotBeforeDate } from "../src/utils/date.ts";
import {
  normalizeRecord,
  serializeFrontmatter,
} from "./content-frontmatter-parity.mjs";

/* Mirrors the blog schema's date fields and refinement in src/content.config.ts. */
const postDates = z
  .object({ date: z.coerce.date(), updated: z.coerce.date().optional() })
  .refine(updatedNotBeforeDate, {
    message: "updated must be on or after date (UTC calendar day).",
    path: ["updated"],
  });

const parse = (updated) =>
  postDates.safeParse({
    date: "2021-06-03",
    ...(updated === undefined ? {} : { updated }),
  });

test("no updated is valid and shows nothing", () => {
  const result = parse(undefined);
  assert.equal(result.success, true);
  assert.equal(result.data.updated, undefined);
});

test("updated on the publish day is valid but not shown", () => {
  const result = parse("2021-06-03");
  assert.equal(result.success, true);
  assert.equal(isLaterUtcDay(result.data.updated, result.data.date), false);
});

test("updated on a later day is valid and shown", () => {
  const result = parse("2026-12-20");
  assert.equal(result.success, true);
  assert.equal(isLaterUtcDay(result.data.updated, result.data.date), true);
});

test("updated before the publish day is rejected", () => {
  const result = parse("2021-06-02");
  assert.equal(result.success, false);
  assert.deepEqual(result.error.issues[0]?.path, ["updated"]);
  assert.match(result.error.issues[0]?.message ?? "", /on or after date/);
});

test("days are UTC calendar days", () => {
  const crossMidnight = parse("2021-06-03T23:30:00-05:00");
  assert.equal(crossMidnight.success, true);
  assert.equal(
    isLaterUtcDay(crossMidnight.data.updated, crossMidnight.data.date),
    true,
  );

  const sameUtcDay = parse("2021-06-03T23:59:59Z");
  assert.equal(sameUtcDay.success, true);
  assert.equal(
    isLaterUtcDay(sameUtcDay.data.updated, sameUtcDay.data.date),
    false,
  );
});

test("an invalid updated fails cleanly", () => {
  const result = parse("nope");
  assert.equal(result.success, false);
  assert.deepEqual(result.error.issues[0]?.path, ["updated"]);
});

test("frontmatter parity preserves blog updated after date and keeps posts without updated unchanged", () => {
  const baseData = {
    title: "Example Post",
    description: "Short description",
    date: "2021-06-03",
    draft: false,
    tags: ["obsidian", "frontend"],
    category: "blog",
  };

  const issuesWithout = [];
  const withoutUpdated = normalizeRecord(
    baseData,
    "blog",
    "src/content/blog/example.md",
    issuesWithout,
  );
  assert.deepEqual(issuesWithout, []);
  const serializedWithout = serializeFrontmatter(withoutUpdated, "blog");
  assert.equal(serializedWithout.includes("updated:"), false);
  assert.equal(
    serializedWithout,
    [
      "---",
      'title: "Example Post"',
      'description: "Short description"',
      'date: "2021-06-03"',
      "draft: false",
      "tags:",
      '  - "obsidian"',
      '  - "frontend"',
      'category: "blog"',
      "---",
      "",
    ].join("\n"),
  );

  const issuesWith = [];
  const withUpdated = normalizeRecord(
    { ...baseData, updated: "2026-12-20" },
    "blog",
    "src/content/blog/example.md",
    issuesWith,
  );
  assert.deepEqual(issuesWith, []);
  const serializedWith = serializeFrontmatter(withUpdated, "blog");
  assert.equal(
    serializedWith,
    [
      "---",
      'title: "Example Post"',
      'description: "Short description"',
      'date: "2021-06-03"',
      'updated: "2026-12-20"',
      "draft: false",
      "tags:",
      '  - "obsidian"',
      '  - "frontend"',
      'category: "blog"',
      "---",
      "",
    ].join("\n"),
  );
});

test("frontmatter parity rejects non-strict updated dates and restricts updated to blog", () => {
  const baseData = {
    title: "Example Post",
    description: "Short description",
    date: "2021-06-03",
    draft: false,
    tags: ["obsidian"],
    category: "blog",
  };

  for (const badUpdated of ["20 Dec 2026", "2026-02-30", "2026-12-20T10:00", ""]) {
    const issues = [];
    normalizeRecord(
      { ...baseData, updated: badUpdated },
      "blog",
      "src/content/blog/example.md",
      issues,
    );
    assert.equal(
      issues.some((issue) => issue.includes("updated is not strict YYYY-MM-DD")),
      true,
      `Expected strict YYYY-MM-DD issue for updated=${JSON.stringify(badUpdated)}`,
    );
  }

  const newsletterIssues = [];
  const newsletterRecord = normalizeRecord(
    { ...baseData, category: "newsletter", updated: "2026-12-20" },
    "newsletter",
    "src/content/newsletter/example.md",
    newsletterIssues,
  );
  assert.deepEqual(newsletterIssues, []);
  assert.equal(
    serializeFrontmatter(newsletterRecord, "newsletter").includes("updated:"),
    false,
  );
});

test("frontmatter parity preserves optional blog featured flag without altering posts without featured", () => {
  const baseData = {
    title: "Featured Post",
    description: "Short description",
    date: "2026-08-07",
    draft: false,
    tags: ["ai", "devtools"],
    category: "blog",
  };

  const issuesWithout = [];
  const withoutFeatured = normalizeRecord(
    baseData,
    "blog",
    "src/content/blog/example.md",
    issuesWithout,
  );
  assert.deepEqual(issuesWithout, []);
  assert.equal(serializeFrontmatter(withoutFeatured, "blog").includes("featured:"), false);

  const issuesWith = [];
  const withFeatured = normalizeRecord(
    { ...baseData, featured: true },
    "blog",
    "src/content/blog/example.md",
    issuesWith,
  );
  assert.deepEqual(issuesWith, []);
  assert.equal(withFeatured.featured, true);
  assert.equal(serializeFrontmatter(withFeatured, "blog").includes("featured: true"), true);
});

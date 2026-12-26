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

test("/contact is a real indexed page in the sitemap with no redirect", async () => {
  const contactPath = join(distDir, "contact.html");
  assert.ok(existsSync(contactPath), "Expected built dist/contact.html");
  const html = await readFile(contactPath, "utf8");
  const mainHtml = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] ?? "";
  const footerHtml = html.match(/<footer\b[^>]*>([\s\S]*?)<\/footer>/i)?.[1] ?? "";
  const mainText = stripTags(mainHtml);

  assert.doesNotMatch(html, /http-equiv=["']refresh["']/i, "/contact must not have meta refresh redirect");
  assert.doesNotMatch(html, /window\.location\.replace/i, "/contact must not redirect via script");
  assert.doesNotMatch(html, /content=["'][^"']*noindex/i, "/contact must not be noindex");
  assert.match(
    html,
    /<link\b[^>]*rel=["']canonical["'][^>]*href=["']https:\/\/ritikpatni\.me\/contact["']/i,
    "/contact canonical must point to https://ritikpatni.me/contact",
  );

  assert.match(mainHtml, /<h1\b[^>]*>\s*Contact\s*<\/h1>/i, "/contact must have h1 Contact");
  assert.match(mainHtml, /<h2\b[^>]*>\s*Profiles\s*<\/h2>/i, "/contact must have h2 Profiles");
  assert.ok(
    mainText.includes("For product work, visual projects, CSS craft, or a quick note."),
    "/contact must include approved lead copy",
  );
  assert.ok(mainHtml.includes("<!--email_off-->"), "/contact must keep <!--email_off--> wrapper");
  assert.ok(mainHtml.includes("<!--/email_off-->"), "/contact must keep <!--/email_off--> wrapper");
  assert.match(mainHtml, /href=["']mailto:hi@ritikpatni\.me["']/i, "/contact must link to mailto:hi@ritikpatni.me");
  assert.match(mainHtml, /data-copy-email=["']hi@ritikpatni\.me["']/i, "/contact must include Copy button");
  assert.match(mainHtml, /href=["']\/about["']/i, "/contact must link to /about");
  assert.ok(
    mainText.includes("Bio, headshot and site links."),
    "/contact must include approved About row description",
  );

  for (const profile of ["GitHub", "LinkedIn", "Instagram", "CSSBattle", "Goodreads"]) {
    assert.ok(mainText.includes(profile), `/contact missing profile ${profile}`);
  }

  assert.ok(
    !footerHtml.includes("band-contact__upper"),
    "/contact footer must not repeat the contact block",
  );

  const sitemap = await readFile(join(distDir, "sitemap.xml"), "utf8");
  assert.ok(
    sitemap.includes("<loc>https://ritikpatni.me/contact</loc>"),
    "sitemap.xml must include https://ritikpatni.me/contact",
  );

  assertA11yBasics("/contact", html);
  assertCopyHygiene("/contact", mainText, html);
});

test("/about renders approved bio, untouched headshot, 'On this site', and single contact band", async () => {
  const aboutPath = join(distDir, "about.html");
  assert.ok(existsSync(aboutPath), "Expected built dist/about.html");
  const html = await readFile(aboutPath, "utf8");
  const mainHtml = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] ?? "";
  const footerHtml = html.match(/<footer\b[^>]*>([\s\S]*?)<\/footer>/i)?.[1] ?? "";
  const mainText = stripTags(mainHtml);

  assert.ok(
    mainText.includes(
      "I'm Ritik Patni, a front-end developer who cares about design, accessibility and speed. I also photograph wildlife.",
    ),
    "/about missing approved lead",
  );
  assert.ok(
    mainText.includes(
      "I've built websites and email workflows, started projects from scratch, and kept older systems running while shipping new features. I like making the developer's day easier with tooling and automation.",
    ),
    "/about missing approved bio paragraph 1",
  );
  assert.ok(
    mainText.includes(
      "Away from code, I photograph wildlife and small things up close. This site holds both: what I build and what I see in the field.",
    ),
    "/about missing approved bio paragraph 2",
  );
  assert.ok(!mainText.includes("Current lens"), "/about must not keep old 'Current lens' section");

  assert.match(mainHtml, /<h2\b[^>]*>\s*On this site\s*<\/h2>/i, "/about must have h2 'On this site'");
  for (const [href, label, desc] of [
    ["/resume", "Resume", "Experience, skills and PDF."],
    ["/uses", "Uses", "Hardware, software and camera gear."],
    ["/now", "Now", "What I am focused on right now."],
    ["/ai", "AI", "How I use AI, and where I stop."],
    ["/colophon", "Colophon", "How this site is made."],
    ["/socials", "Socials", "Where else to find me."],
  ]) {
    assert.match(mainHtml, new RegExp(`href=["']${href}["']`, "i"), `/about missing link ${href}`);
    assert.ok(mainText.includes(label), `/about missing label ${label}`);
    assert.ok(mainText.includes(desc), `/about missing description "${desc}"`);
  }

  // Headshot img exists, points to local built asset identical to source file
  const imgMatch = mainHtml.match(/<img\b[^>]*class=["'][^"']*\bheadshot-plate__img\b[^"']*["'][^>]*>/i);
  assert.ok(imgMatch, "/about must render headshot image");
  const srcMatch = imgMatch[0].match(/\bsrc=["']([^"']+)["']/i);
  assert.ok(srcMatch, "Headshot img must have src");
  assert.ok(!/^https?:\/\//i.test(srcMatch[1]), `Headshot src must be local, got ${srcMatch[1]}`);
  const builtHeadshotPath = join(distDir, srcMatch[1].replace(/^\//, ""));
  assert.ok(existsSync(builtHeadshotPath), `Built headshot file missing: ${builtHeadshotPath}`);
  const [sourceBytes, builtBytes] = await Promise.all([
    readFile(join(rootDir, "src/pages/about/_headshot.jpg")),
    readFile(builtHeadshotPath),
  ]);
  assert.ok(sourceBytes.equals(builtBytes), "Built headshot must match source file byte-for-byte");

  // Single contact band with #connect anchor, email_off, Copy button, and compact footer
  assert.match(mainHtml, /\bid=["']connect["']/i, "/about must preserve #connect anchor");
  assert.ok(mainHtml.includes("<!--email_off-->"), "/about must keep <!--email_off--> wrapper");
  assert.ok(mainHtml.includes("<!--/email_off-->"), "/about must keep <!--/email_off--> wrapper");
  assert.match(mainHtml, /data-copy-email=["']hi@ritikpatni\.me["']/i, "/about must include Copy button");
  assert.ok(
    !footerHtml.includes("band-contact__upper"),
    "/about footer must not repeat the contact block",
  );

  assertA11yBasics("/about", html);
  assertCopyHygiene("/about", mainText, html);
});

test("Copy button press scale is gated behind prefers-reduced-motion: no-preference", async () => {
  const astroDir = join(distDir, "_astro");
  const cssFiles = (await readdir(astroDir)).filter((f) => f.endsWith(".css"));
  const allCss = (
    await Promise.all(cssFiles.map((f) => readFile(join(astroDir, f), "utf8")))
  ).join("\n");

  assert.match(
    allCss,
    /@media\s*\(\s*prefers-reduced-motion\s*:\s*no-preference\s*\)\s*\{[^}]*\.connect-band__copy:active\{transform:scale\(\.?97\)/,
    "Copy button :active scale must only apply under prefers-reduced-motion: no-preference",
  );
  assert.doesNotMatch(
    allCss,
    /(?:^|\}):root:not\(\[data-input-modality=keyboard\]\)\s*\.connect-band__copy:active\{transform:scale/,
    "Copy button :active scale must not sit outside prefers-reduced-motion: no-preference",
  );
});

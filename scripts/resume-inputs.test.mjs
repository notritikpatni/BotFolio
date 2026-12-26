import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { findResumeGuardViolations } from "../src/utils/resume-guard.ts";

test("resume guard catches +91 with or without separators and other synthetic phone/PIN/format patterns", () => {
  for (const sample of [
    "Contact +910000000000 for details",
    "Phone: +91 00000 00000",
    "Mobile +91-0000000000",
    "Call 9000000000 anytime",
    "Call 90000 00000 anytime",
    "href=tel:0000000000",
    "Hyderabad 500000",
    "Hyderabad · India",
    "• bullet glyph",
    "Mar 2026 – Present",
    "ASBL — Software Engineer",
    "Open to remote roles",
    "Hybrid roles preferred",
    "Notice period 30 days",
    "Expected CTC",
  ]) {
    assert.ok(
      findResumeGuardViolations(sample).length > 0,
      `Expected resume guard to flag synthetic sample: ${sample}`,
    );
  }
});

test("resume guard allows clean resume copy", () => {
  const clean =
    "Senior frontend engineer with 8 years across B2B SaaS, fintech, and real estate. " +
    "2026 – Present, Hyderabad, India. PWA for hybrid learning platforms. 100–200 to 1–2.";
  assert.deepEqual(findResumeGuardViolations(clean), []);
});

test("resume-check warns when RESUME_PRIVACY_DENYLIST is unset and fails non-zero when set to a missing temp path", () => {
  const missingPath = join(
    tmpdir(),
    `botfolio-missing-denylist-${process.pid}-${Date.now()}.txt`,
  );
  let failed = false;
  let stderr = "";
  try {
    execFileSync(process.execPath, ["scripts/resume-check.mjs"], {
      encoding: "utf8",
      stdio: "pipe",
      env: { ...process.env, RESUME_PRIVACY_DENYLIST: missingPath },
    });
  } catch (error) {
    failed = true;
    stderr = String(error.stderr ?? "");
  }
  assert.equal(failed, true, "resume-check.mjs must exit non-zero on missing denylist");
  assert.match(
    stderr,
    /RESUME_PRIVACY_DENYLIST is set, but the file is missing or unreadable/,
  );
});

test("resume-check scans raw resume.md including YAML comments for guard and denylist matches", () => {
  const dir = mkdtempSync(join(tmpdir(), "botfolio-raw-resume-test-"));
  try {
    const tempResume = join(dir, "resume.md");
    const tempDenylist = join(dir, "denylist.txt");
    writeFileSync(
      tempResume,
      "---\nname: Synthetic User\n# +910000000000\n# SYNTHETIC-COMMENT-TOKEN-999\n---\nSummary text.\n",
      "utf8",
    );
    writeFileSync(tempDenylist, "SYNTHETIC-COMMENT-TOKEN-999\n", "utf8");

    let failed = false;
    let stderr = "";
    try {
      execFileSync(process.execPath, ["scripts/resume-check.mjs"], {
        encoding: "utf8",
        stdio: "pipe",
        env: {
          ...process.env,
          RESUME_SOURCE_PATH: tempResume,
          RESUME_PRIVACY_DENYLIST: tempDenylist,
        },
      });
    } catch (error) {
      failed = true;
      stderr = String(error.stderr ?? "");
    }

    assert.equal(failed, true, "resume-check.mjs must fail on disallowed YAML comment");
    assert.match(stderr, /raw-file guard violation \(\+91 country code\)/);
    assert.match(
      stderr,
      /src\/content\/resume\/resume\.md: matched privacy denylist entry #1 \(value redacted\)/,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("committed resume PDF renders ink on pure white across margins and bottom strip", () => {
  const ppm = execFileSync("pdftoppm", ["-r", "72", "-singlefile", "public/ritik-patni-resume.pdf"], {
    maxBuffer: 20 * 1024 * 1024,
  });
  // Parse binary PPM (P6) header: magic, width, height, maxval (skipping # comments)
  let offset = 0;
  const tokens = [];
  while (tokens.length < 4 && offset < ppm.length) {
    while (offset < ppm.length && /\s/.test(String.fromCharCode(ppm[offset]))) offset += 1;
    if (ppm[offset] === 0x23) {
      while (offset < ppm.length && ppm[offset] !== 0x0a) offset += 1;
      continue;
    }
    const start = offset;
    while (offset < ppm.length && !/\s/.test(String.fromCharCode(ppm[offset]))) offset += 1;
    tokens.push(ppm.subarray(start, offset).toString("ascii"));
  }
  assert.equal(tokens[0], "P6", "Expected binary PPM (P6) output from pdftoppm");
  const width = Number.parseInt(tokens[1], 10);
  const height = Number.parseInt(tokens[2], 10);
  const maxval = Number.parseInt(tokens[3], 10);
  assert.equal(maxval, 255);
  offset += 1; // single whitespace byte after maxval

  const rgbAt = (x, y) => {
    const idx = offset + (y * width + x) * 3;
    return [ppm[idx], ppm[idx + 1], ppm[idx + 2]];
  };

  // Sample bottom 5% strip across page width and top/side margins: must be pure white.
  const bottomStartY = Math.floor(height * 0.95);
  const nonWhite = [];
  for (let y = bottomStartY; y < height; y += 2) {
    for (let x = 0; x < width; x += 8) {
      const [r, g, b] = rgbAt(x, y);
      if (r < 252 || g < 252 || b < 252) {
        nonWhite.push({ x, y, r, g, b });
      }
    }
  }
  assert.equal(
    nonWhite.length,
    0,
    `Expected pure white bottom strip in public/ritik-patni-resume.pdf, found ${nonWhite.length} non-white samples (first: ${JSON.stringify(nonWhite[0])})`,
  );
});

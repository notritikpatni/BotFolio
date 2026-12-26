#!/usr/bin/env node
/**
 * Measure mobile web performance (median of 3 cold loads) via CDP + PerformanceObserver.
 *
 * Usage:
 *   node scripts/perf-measure.mjs [--json] <url> [<url> ...]
 *   node scripts/perf-measure.mjs --self-test
 *
 * Environment overrides (no hard-coded host paths):
 *   PLAYWRIGHT_CORE_PATH      Path to playwright-core package (optional; falls back to module resolution)
 *   CHROME_PATH               Path to Chromium binary (optional; falls back to Playwright cache)
 *   PLAYWRIGHT_BROWSERS_PATH  Directory containing Playwright browsers (optional)
 */

import assert from "node:assert/strict";
import { accessSync, constants as fsConstants, existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";

// Lighthouse DevTools mobile Slow 4G preset (requestLatencyMs = 150 * 3.75 = 562.5,
// download = 1.6 * 1024 * 0.9 Kbps, upload = 750 * 0.9 Kbps). Chrome CDP treats
// latency as a minimum floor, so 562.5 ms actively throttles real RTT on this host.
export const THROTTLE_PROFILE = {
  runs: 3,
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  cpuSlowdownRate: 4,
  network: {
    label: "Lighthouse DevTools Mobile Slow 4G (1474.6 Kbps down, 675 Kbps up, 562.5 ms latency floor)",
    latencyMs: 562.5,
    downloadBytesPerSec: Math.floor((1.6 * 1024 * 1024 * 0.9) / 8),
    uploadBytesPerSec: Math.floor((750 * 1024 * 0.9) / 8),
    connectionType: "cellular4g",
  },
  userAgent:
    "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
};

export function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function spread(values) {
  if (!values.length) return { min: null, max: null };
  return { min: Math.min(...values), max: Math.max(...values) };
}

export function computeCls(shifts) {
  let maxScore = 0;
  let windowScore = 0;
  let windowStart = 0;
  let prevTime = 0;

  for (const entry of shifts) {
    if (entry.hadRecentInput) continue;
    const t = entry.startTime;
    if (windowScore === 0 || t - prevTime > 1000 || t - windowStart > 5000) {
      windowStart = t;
      windowScore = entry.value;
    } else {
      windowScore += entry.value;
    }
    prevTime = t;
    if (windowScore > maxScore) maxScore = windowScore;
  }
  return maxScore;
}

export function computeTbt(longTasks, fcpMs) {
  const baseline = Number.isFinite(fcpMs) ? fcpMs : 0;
  let total = 0;
  for (const task of longTasks) {
    const end = task.startTime + task.duration;
    if (end <= baseline) continue;
    const clipped = task.startTime < baseline ? end - baseline : task.duration;
    if (clipped > 50) total += clipped - 50;
  }
  return total;
}

export function assertValidSample(url, status, lcpMs) {
  if (status !== 200) {
    throw new Error(`Expected HTTP 200 for ${url}, got ${status}`);
  }
  if (lcpMs === null || !Number.isFinite(lcpMs) || lcpMs <= 0) {
    throw new Error(`Missing or invalid LCP (${String(lcpMs)}) for ${url}`);
  }
}

function isExecutable(filePath) {
  try {
    accessSync(filePath, fsConstants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function findChromiumExecutable() {
  if (process.env.CHROME_PATH) {
    if (isExecutable(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
    throw new Error(`CHROME_PATH is not executable: ${process.env.CHROME_PATH}`);
  }

  const cacheDir =
    process.env.PLAYWRIGHT_BROWSERS_PATH || join(homedir(), ".cache", "ms-playwright");
  if (!existsSync(cacheDir)) return undefined;

  const byRevisionDesc = (a, b) =>
    Number.parseInt(b.split("-").pop() ?? "0", 10) -
    Number.parseInt(a.split("-").pop() ?? "0", 10);

  const entries = readdirSync(cacheDir);
  const fullDirs = entries.filter((d) => d.startsWith("chromium-")).sort(byRevisionDesc);
  for (const dir of fullDirs) {
    for (const candidate of [
      join(cacheDir, dir, "chrome-linux64", "chrome"),
      join(cacheDir, dir, "chrome-linux", "chrome"),
      join(cacheDir, dir, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing"),
    ]) {
      if (isExecutable(candidate)) return candidate;
    }
  }

  const shellDirs = entries
    .filter((d) => d.startsWith("chromium_headless_shell-"))
    .sort(byRevisionDesc);
  for (const dir of shellDirs) {
    for (const candidate of [
      join(cacheDir, dir, "chrome-headless-shell-linux64", "chrome-headless-shell"),
      join(cacheDir, dir, "chrome-linux", "headless_shell"),
    ]) {
      if (isExecutable(candidate)) return candidate;
    }
  }

  return undefined;
}

async function loadPlaywrightCore() {
  const override = process.env.PLAYWRIGHT_CORE_PATH;
  if (override) {
    const abs = resolve(override);
    const entry = existsSync(join(abs, "index.mjs"))
      ? join(abs, "index.mjs")
      : existsSync(join(abs, "index.js"))
        ? join(abs, "index.js")
        : abs;
    return import(pathToFileURL(entry).href);
  }
  try {
    return await import("playwright-core");
  } catch (error) {
    throw new Error(
      "Could not import playwright-core. Set PLAYWRIGHT_CORE_PATH to a playwright-core install.",
      { cause: error },
    );
  }
}

const INIT_METRICS_SCRIPT = () => {
  const store = { fcp: null, lcp: null, shifts: [], longTasks: [] };
  window.__perfMetrics = store;

  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        if (e.name === "first-contentful-paint" && store.fcp === null) {
          store.fcp = e.startTime;
        }
      }
    }).observe({ type: "paint", buffered: true });
  } catch {}

  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        store.lcp = e.startTime;
      }
    }).observe({ type: "largest-contentful-paint", buffered: true });
  } catch {}

  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        store.shifts.push({
          startTime: e.startTime,
          value: e.value,
          hadRecentInput: Boolean(e.hadRecentInput),
        });
      }
    }).observe({ type: "layout-shift", buffered: true });
  } catch {}

  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        store.longTasks.push({ startTime: e.startTime, duration: e.duration });
      }
    }).observe({ type: "longtask", buffered: true });
  } catch {}
};

function sameOrigin(targetOrigin, reqUrl) {
  try {
    return new URL(reqUrl).origin === targetOrigin;
  } catch {
    return false;
  }
}

async function measureOnce(browser, url) {
  const targetOrigin = new URL(url).origin;
  const context = await browser.newContext({
    viewport: THROTTLE_PROFILE.viewport,
    deviceScaleFactor: THROTTLE_PROFILE.deviceScaleFactor,
    isMobile: true,
    hasTouch: true,
    userAgent: THROTTLE_PROFILE.userAgent,
  });

  try {
    const page = await context.newPage();
    await page.addInitScript(INIT_METRICS_SCRIPT);

    const cdp = await context.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
    await cdp.send("Emulation.setCPUThrottlingRate", {
      rate: THROTTLE_PROFILE.cpuSlowdownRate,
    });
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: THROTTLE_PROFILE.network.latencyMs,
      downloadThroughput: THROTTLE_PROFILE.network.downloadBytesPerSec,
      uploadThroughput: THROTTLE_PROFILE.network.uploadBytesPerSec,
      connectionType: THROTTLE_PROFILE.network.connectionType,
    });

    const requests = new Map();
    cdp.on("Network.responseReceived", (ev) => {
      const mime = ev.response?.mimeType ?? "";
      const isScript =
        ev.type === "Script" || /javascript|ecmascript/i.test(mime);
      const isFirstParty = sameOrigin(targetOrigin, ev.response?.url ?? "");
      requests.set(ev.requestId, {
        isScript,
        isFirstParty,
        bytes: 0,
      });
    });
    cdp.on("Network.loadingFinished", (ev) => {
      const entry = requests.get(ev.requestId);
      if (entry) {
        entry.bytes = ev.encodedDataLength ?? 0;
      } else {
        requests.set(ev.requestId, {
          isScript: false,
          isFirstParty: false,
          bytes: ev.encodedDataLength ?? 0,
        });
      }
    });

    const response = await page.goto(url, { waitUntil: "load", timeout: 60000 });
    const status = response?.status() ?? 0;
    await page.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(500);

    const raw = await page.evaluate(() => window.__perfMetrics);
    assertValidSample(url, status, raw.lcp);

    let totalBytes = 0;
    let jsBytes = 0;
    let firstPartyBytes = 0;
    let firstPartyJsBytes = 0;
    for (const req of requests.values()) {
      totalBytes += req.bytes;
      if (req.isScript) jsBytes += req.bytes;
      if (req.isFirstParty) {
        firstPartyBytes += req.bytes;
        if (req.isScript) firstPartyJsBytes += req.bytes;
      }
    }

    return {
      status,
      totalBytes,
      jsBytes,
      firstPartyBytes,
      firstPartyJsBytes,
      lcpMs: raw.lcp,
      cls: computeCls(raw.shifts),
      tbtMs: computeTbt(raw.longTasks, raw.fcp),
    };
  } finally {
    await context.close();
  }
}

async function measureUrl(browser, url, runs = THROTTLE_PROFILE.runs) {
  const samples = [];
  for (let i = 0; i < runs; i += 1) {
    samples.push(await measureOnce(browser, url));
  }
  const lcpValues = samples.map((s) => Math.round(s.lcpMs));
  const tbtValues = samples.map((s) => Math.round(s.tbtMs));
  return {
    url,
    runs,
    status: 200,
    totalBytes: Math.round(median(samples.map((s) => s.totalBytes))),
    jsBytes: Math.round(median(samples.map((s) => s.jsBytes))),
    firstPartyBytes: Math.round(median(samples.map((s) => s.firstPartyBytes))),
    firstPartyJsBytes: Math.round(median(samples.map((s) => s.firstPartyJsBytes))),
    lcpMs: Math.round(median(lcpValues)),
    lcpSpreadMs: spread(lcpValues),
    cls: Number(median(samples.map((s) => s.cls)).toFixed(4)),
    tbtMs: Math.round(median(tbtValues)),
    tbtSpreadMs: spread(tbtValues),
    samples,
  };
}

function runSelfTest() {
  assert.equal(median([300, 100, 200]), 200);
  assert.equal(median([10, 20, 30, 40]), 25);
  assert.deepEqual(spread([300, 100, 200]), { min: 100, max: 300 });
  assert.equal(
    computeCls([
      { startTime: 100, value: 0.05, hadRecentInput: false },
      { startTime: 500, value: 0.04, hadRecentInput: false },
      { startTime: 700, value: 0.5, hadRecentInput: true },
      { startTime: 2500, value: 0.03, hadRecentInput: false },
    ]),
    0.09,
  );
  assert.equal(
    computeTbt(
      [
        { startTime: 100, duration: 80 }, // ends before FCP
        { startTime: 480, duration: 90 }, // 70ms after FCP -> 20ms blocking
        { startTime: 700, duration: 40 }, // <= 50ms -> 0ms
        { startTime: 900, duration: 120 }, // 70ms blocking
      ],
      500,
    ),
    90,
  );
  assert.doesNotThrow(() => assertValidSample("https://example.com/", 200, 1200));
  assert.throws(() => assertValidSample("https://example.com/", 404, 1200), /HTTP 200/);
  assert.throws(() => assertValidSample("https://example.com/", 200, null), /LCP/);
  assert.throws(() => assertValidSample("https://example.com/", 200, 0), /LCP/);
  console.log("perf-measure self-test passed");
}

function formatKb(bytes) {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--self-test")) {
    runSelfTest();
    return;
  }

  const jsonOutput = args.includes("--json");
  const urls = args.filter((a) => !a.startsWith("--"));
  if (urls.length === 0) {
    console.error("Usage: node scripts/perf-measure.mjs [--json] <url> [<url> ...]");
    process.exit(1);
  }

  const pw = await loadPlaywrightCore();
  const chromium = pw.chromium ?? pw.default?.chromium;
  if (!chromium) throw new Error("Loaded playwright-core does not export chromium.");

  const executablePath = findChromiumExecutable();
  const launchArgs = ["--disable-dev-shm-usage"];
  if (typeof process.getuid === "function" && process.getuid() === 0) {
    launchArgs.push("--no-sandbox");
  }

  const browser = await chromium.launch({
    headless: true,
    executablePath,
    args: launchArgs,
  });

  try {
    const results = [];
    for (const url of urls) {
      const result = await measureUrl(browser, url);
      results.push(result);
      if (!jsonOutput) {
        console.log(
          `${result.url} | status=${result.status} | weight=${formatKb(result.totalBytes)} (1p ${formatKb(result.firstPartyBytes)}) | js=${formatKb(result.jsBytes)} (1p ${formatKb(result.firstPartyJsBytes)}) | LCP=${result.lcpMs} ms (${result.lcpSpreadMs.min}-${result.lcpSpreadMs.max}) | CLS=${result.cls} | TBT=${result.tbtMs} ms (${result.tbtSpreadMs.min}-${result.tbtSpreadMs.max})`,
        );
      }
    }
    if (jsonOutput) {
      console.log(JSON.stringify({ throttle: THROTTLE_PROFILE, results }, null, 2));
    }
  } finally {
    await browser.close();
  }
}

const isMain =
  process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}

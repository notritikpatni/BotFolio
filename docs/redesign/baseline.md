# ritikpatni.me Redesign: Performance Baseline and Preview Setup

**Measured:** 26 Dec 2026 against live `https://ritikpatni.me`
**Baseline commit:** `cb429f1d` (`upstream/main` / `redesign` branch point)
**Tool:** `scripts/perf-measure.mjs`

## Throttle and measurement settings

Every row below is the median of 3 cold loads in fresh Chromium browser contexts with browser cache disabled, plus the `min-max` spread across the 3 runs for LCP and TBT. Any non-200 HTTP response or missing LCP entry fails the measurement run.

| Setting | Value |
| --- | --- |
| Runs per URL | 3 (median reported per metric, plus `min-max` spread for LCP and TBT) |
| Viewport | `390x844`, `deviceScaleFactor: 2`, `isMobile: true`, `hasTouch: true` |
| CPU throttle | `4x` slowdown (`Emulation.setCPUThrottlingRate`) |
| Network throttle | Lighthouse DevTools Mobile Slow 4G (`1474.6 Kbps` down = `1.6 * 1024 * 0.9`, `675 Kbps` up = `750 * 0.9`, `562.5 ms` latency floor, `cellular4g`). Chrome CDP treats `latency` as a minimum floor rather than an added delay, so `562.5 ms` actively throttles RTT on this host. |
| Cache | Disabled (`Network.setCacheDisabled: true`) |
| Byte accounting | Wire transfer bytes (`encodedDataLength` from CDP `Network.loadingFinished`). Reported as both total (all origins, including analytics and external book covers) and first-party (`1p`, same origin only). |
| Web Vitals | `PerformanceObserver` for LCP (`largest-contentful-paint`), session-window CLS (`layout-shift`, excluding recent input), and TBT (`longtask` blocking time > 50 ms after FCP) |

### Running the script

The script has zero added dependencies and reads external browser paths via environment variables:

```bash
PLAYWRIGHT_CORE_PATH=/path/to/node_modules/playwright-core \
  node scripts/perf-measure.mjs https://ritikpatni.me/
```

Optional overrides: `CHROME_PATH` (explicit Chromium binary) and `PLAYWRIGHT_BROWSERS_PATH` (Playwright browser cache directory; defaults to `$HOME/.cache/ms-playwright`). Run `node scripts/perf-measure.mjs --self-test` to verify the aggregation and validation helpers (`median`, `spread`, `computeCls`, `computeTbt`, `assertValidSample`).

## Live site baseline (26 Dec 2026)

| Page type | Path | Total weight (1p weight) | Total JS (1p JS) | LCP (min-max) | CLS | TBT (min-max) |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Home | `/` | 331.0 KB (304.4 KB) | 65.1 KB (39.7 KB) | 2072 ms (2052-2356) | 0.1339 | 325 ms (305-373) |
| Blog | `/blog` | 282.1 KB (255.5 KB) | 55.7 KB (30.3 KB) | 1880 ms (1820-1932) | 0.0003 | 480 ms (364-723) |
| Post | `/blog/building-quality-gated-ai-code-review-loops` | 411.7 KB (385.1 KB) | 59.4 KB (34.0 KB) | 1984 ms (1888-2088) | 0.0004 | 370 ms (324-430) |
| Library | `/library` | 459.1 KB (259.5 KB) | 55.8 KB (30.4 KB) | 3192 ms (3180-3248) | 0.0000 | 354 ms (330-356) |
| Book | `/library/books/book-the-white-tiger` | 387.1 KB (248.9 KB) | 55.5 KB (30.1 KB) | 3620 ms (3488-3736) | 0.0000 | 314 ms (268-345) |
| About | `/about` | 276.9 KB (250.3 KB) | 55.6 KB (30.2 KB) | 1812 ms (1748-1816) | 0.0000 | 305 ms (274-373) |
| Photography | `/photography` | 830.9 KB (804.3 KB) | 65.2 KB (39.8 KB) | 2792 ms (2736-2888) | 0.0006 | 480 ms (383-1104) |
| Coding | `/coding` | 274.8 KB (248.3 KB) | 56.2 KB (30.8 KB) | 1832 ms (1804-1860) | 0.0000 | 347 ms (332-394) |
| Resume | `/resume` | 279.4 KB (252.9 KB) | 56.8 KB (31.4 KB) | 2016 ms (1996-2056) | 0.0000 | 554 ms (505-669) |
| Archive | `/archive` | 304.2 KB (277.7 KB) | 56.1 KB (30.7 KB) | 1724 ms (1712-1888) | 0.0012 | 517 ms (419-638) |
| Now | `/now` | 325.9 KB (299.0 KB) | 55.5 KB (30.1 KB) | 1804 ms (1764-1872) | 0.0000 | 333 ms (330-395) |

Exact byte counts (median of 3):

- `/` total 338,934 B (1p 311,744 B), JS 66,699 B (1p 40,684 B)
- `/blog` total 288,832 B (1p 261,656 B), JS 57,061 B (1p 31,053 B)
- `/blog/building-quality-gated-ai-code-review-loops` total 421,552 B (1p 394,364 B), JS 60,859 B (1p 34,848 B)
- `/library` total 470,162 B (1p 265,711 B), JS 57,156 B (1p 31,144 B)
- `/library/books/book-the-white-tiger` total 396,385 B (1p 254,836 B), JS 56,873 B (1p 30,865 B)
- `/about` total 283,529 B (1p 256,337 B), JS 56,941 B (1p 30,924 B)
- `/photography` total 850,824 B (1p 823,563 B), JS 66,724 B (1p 40,706 B)
- `/coding` total 281,443 B (1p 254,258 B), JS 57,537 B (1p 31,521 B)
- `/resume` total 286,141 B (1p 258,957 B), JS 58,159 B (1p 32,150 B)
- `/archive` total 311,516 B (1p 284,333 B), JS 57,459 B (1p 31,446 B)
- `/now` total 333,692 B (1p 306,187 B), JS 56,810 B (1p 30,795 B)

### Baseline status against spec section 7 budgets

Spec section 7 limits remain unchanged: a slice fails if `LCP > 2500 ms`, `CLS > 0.1`, `TBT > 200 ms`, or page weight or JS size is more than `+10%` over baseline without a reason Ritik accepts.

Routes already exceeding spec section 7 limits on the live site before any redesign change:
- **Home CLS (`0.1339`):** exceeds `0.1` across all 3 runs. Slice 2 should resolve this.
- **Library (`3192 ms`), Book (`3620 ms`), and Photography (`2792 ms`) LCP:** exceed `2500 ms` under Lighthouse Slow 4G due to cover and gallery image loads (note that external book covers add ~140-200 KB on Library and Book). Slices 3 and 5 should optimize image sizing and loading to meet `<= 2500 ms`.
- **All 11 routes TBT (`305 ms` to `554 ms` median, with wide per-run spreads up to `1104 ms`):** exceed `200 ms` under `4x` CPU slowdown on this shared 2-core host.

### Open decision needed from Ritik (TBT gate on this host)

Because every baseline route currently measures above `200 ms` TBT under `4x` CPU slowdown on this 2-core host (and TBT varies widely run to run under shared CPU load), **every slice would fail spec section 7 as written** unless a host measurement rule is agreed. No limit has been loosened here. Options for Ritik to pick before Slice 1 review:
1. Calibrate the script's CPU slowdown multiplier for this host's single-core speed (so live baseline sits in line with mid-range mobile Lighthouse TBT), or
2. Approve a host-specific baseline-relative TBT check (no regression over the route's baseline) while keeping the strict `<= 200 ms` requirement for real mobile / Lighthouse verification, or
3. Keep the strict `<= 200 ms` gate at `4x` on this host and treat reducing main-thread blocking on the shared shell as part of Slice 1.

## Pre-existing QA status (`npm ci && npm run qa:site`)

Recorded at baseline commit `cb429f1d` before any redesign edits:

- **`npm ci`:** passed (305 packages installed). Note: npm reported 5 pre-existing audit advisories (3 moderate, 2 high).
- **`npm run qa:site`:** **0 failures** (exit code 0 across every check):
  - `npm run check` (`astro check`): 0 errors, 0 warnings, 1 pre-existing TypeScript hint (`scripts/validate-gallery.mjs:50:10`, unused `info` function).
  - `npm run build` (`astro build && pagefind --site dist`): passed.
  - `npm run a11y:routes`: passed (`ok: true`, all generated HTML routes).
  - `npm run routes:ci`: passed (`ok: true`).
  - `npm run resume:check`: passed (`ok: true`, 237 HTML files scanned; expected warning that `RESUME_PRIVACY_DENYLIST` is unset).
  - `node --test` suite (6 test files): 58 passed, 0 failed.

## Preview links (serving options and recommendation)

Every slice requires a preview link for owner review on phone and desktop (spec section 2). Private access limited to the owner's devices is preferred. No host, Tailscale, or public server configuration was changed in Task 0.

### Options considered

1. **Tailscale Serve (HTTPS, tailnet-only) proxying a local preview server on this host (Recommended)**
   - **How it works:** Build the slice (`npm run build`), serve `dist/` on loopback (`127.0.0.1:<preview-port>` via `astro preview`, or `wrangler pages dev dist` for slices that test redirects/headers/Functions), and map an unused HTTPS port in Tailscale Serve (`tailscale serve --bg --https=<preview-port> http://127.0.0.1:<preview-port>`). Stop or replace the single preview slot when switching slices so only one preview runs on the 2-core / 8 GB host.
   - **Pros:** Strictly private to the owner's Tailscale devices (phone and laptops are already on the tailnet); automatic valid HTTPS certificate on `<host>.<tailnet>.ts.net:<preview-port>` (needed for Clipboard API on About/Contact, realistic iOS Safari behaviour, and no insecure-context warnings); zero DNS or third-party account changes; fast rebuild-and-reload loop.
   - **Cons:** Requires the owner's phone to have Tailscale connected; `astro preview` does not execute Cloudflare `_redirects`, `_headers`, or Pages Functions (use `wrangler pages dev dist` behind the same Tailscale Serve proxy for Slice 7 and final pre-release verification).

2. **Direct Tailscale IP over plain HTTP (`http://<tailscale-ip>:<port>`)**
   - **Pros:** Private to tailnet; requires zero `tailscale serve` commands.
   - **Cons:** Plain HTTP triggers browser insecure-context restrictions (for example, `navigator.clipboard` fails on non-localhost HTTP) and mobile browser warnings; less ergonomic URL to open on a phone.

3. **Cloudflare Pages preview deployments on the fork**
   - **Pros:** Exact production parity for `_headers`, `_redirects`, and Pages Functions; per-branch URLs.
   - **Cons:** Preview URLs on `*.pages.dev` are public unless Cloudflare Access is configured; the fork currently has no CI or Cloudflare Pages project connected (spec section 2).

4. **Public tunnel (Tailscale Funnel or Cloudflare Tunnel)**
   - **Pros:** Works without Tailscale on the viewing device.
   - **Cons:** Exposes unapproved work-in-progress builds on the public internet, conflicting with the private-preview preference.

### Recommendation

Use **Option 1: Tailscale Serve over HTTPS (tailnet-only)** on a single dedicated unused HTTPS port on this host, proxying `dist/` on `127.0.0.1`:
- For visual, responsive, and motion slices (Slices 1 to 6, 8, 9), serve `dist/` with a lightweight clean-URL static server (mirroring `format: 'file'` slashless routes like `/about` -> `/about.html`) or `astro preview`.
- For Slice 7 (redirects) and Task 10 (full pre-launch preview), serve `dist/` with `wrangler pages dev` behind the same tailnet-only HTTPS port so `_redirects`, `_headers`, and Functions are verified end to end.
- Keep only one build or preview active at a time on this host, and tear down the Tailscale Serve mapping once the redesign ships.

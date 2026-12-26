# ritikpatni.me Redesign: Performance Baseline and Preview Setup

**Measured:** 26 Dec 2026 against live `https://ritikpatni.me`
**Baseline commit:** `cb429f1d` (`upstream/main` / `redesign` branch point)
**Tool:** `scripts/perf-measure.mjs`

## Throttle and measurement settings

Every row below is the median of 3 cold loads in fresh Chromium browser contexts with browser cache disabled.

| Setting | Value |
| --- | --- |
| Runs per URL | 3 (median reported per metric) |
| Viewport | `390x844`, `deviceScaleFactor: 2`, `isMobile: true`, `hasTouch: true` |
| CPU throttle | `4x` slowdown (`Emulation.setCPUThrottlingRate`) |
| Network throttle | Mobile Slow 4G (`1.6 Mbps` down, `750 Kbps` up, `150 ms` RTT, `cellular4g`) |
| Cache | Disabled (`Network.setCacheDisabled: true`) |
| Byte accounting | Wire transfer bytes (`encodedDataLength` from CDP `Network.loadingFinished`, including third-party requests such as analytics) |
| Web Vitals | `PerformanceObserver` for LCP (`largest-contentful-paint`), session-window CLS (`layout-shift`, excluding recent input), and TBT (`longtask` blocking time > 50 ms after FCP) |

### Running the script

The script has zero added dependencies and reads external browser paths via environment variables:

```bash
PLAYWRIGHT_CORE_PATH=/path/to/node_modules/playwright-core \
  node scripts/perf-measure.mjs https://ritikpatni.me/
```

Optional overrides: `CHROME_PATH` (explicit Chromium binary) and `PLAYWRIGHT_BROWSERS_PATH` (Playwright browser cache directory; defaults to `$HOME/.cache/ms-playwright`). Run `node scripts/perf-measure.mjs --self-test` to verify the aggregation helpers (`median`, `computeCls`, `computeTbt`).

## Live site baseline (26 Dec 2026)

| Page type | Path | Page weight | JS bytes | LCP | CLS | TBT |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Home | `/` | 331.5 KB (339,424 B) | 65.6 KB (67,188 B) | 1220 ms | 0.1339 | 351 ms |
| Blog | `/blog` | 283.1 KB (289,944 B) | 56.3 KB (57,632 B) | 1444 ms | 0.0003 | 336 ms |
| Post | `/blog/building-quality-gated-ai-code-review-loops` | 410.8 KB (420,659 B) | 59.3 KB (60,699 B) | 1356 ms | 0.0004 | 363 ms |
| Library | `/library` | 459.6 KB (470,630 B) | 56.2 KB (57,592 B) | 2856 ms | 0.0000 | 527 ms |
| Book | `/library/books/book-the-white-tiger` | 388.3 KB (397,670 B) | 56.8 KB (58,149 B) | 2232 ms | 0.0000 | 398 ms |
| About | `/about` | 276.7 KB (283,387 B) | 55.5 KB (56,808 B) | 1196 ms | 0.0000 | 375 ms |
| Photography | `/photography` | 690.5 KB (707,113 B) | 65.2 KB (66,766 B) | 1380 ms | 0.0006 | 353 ms |
| Coding | `/coding` | 274.9 KB (281,536 B) | 56.3 KB (57,631 B) | 1144 ms | 0.0000 | 338 ms |
| Resume | `/resume` | 277.6 KB (284,229 B) | 54.9 KB (56,248 B) | 1436 ms | 0.0000 | 475 ms |
| Archive | `/archive` | 303.8 KB (311,093 B) | 55.7 KB (57,027 B) | 1492 ms | 0.0012 | 350 ms |
| Now | `/now` | 325.1 KB (332,952 B) | 55.0 KB (56,335 B) | 1236 ms | 0.0000 | 368 ms |

### Baseline observations against spec section 7 budgets

Spec section 7 limits are: LCP <= 2500 ms, CLS <= 0.1, TBT <= 200 ms, and page weight / JS bytes within +10% of baseline (unless accepted by the owner).

Already above spec limits on the live site before any redesign change:
- **Home CLS (`0.1339`):** exceeds `0.1` on live (repeatable across all 3 runs). Slice 2 should bring this well under `0.1`.
- **Library LCP (`2856 ms`):** exceeds `2500 ms` on live due to cover imagery. Slice 3 should bring this under `2500 ms`.
- **TBT (`336 ms` to `527 ms` across all 11 routes):** exceeds `200 ms` on live under `4x` CPU throttling on this shared 2-core host. When evaluating slices on the same host, compare against both the 200 ms absolute target and the route's baseline TBT, and run measurements when no build is competing for CPU.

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

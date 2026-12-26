# ritikpatni.me Redesign: Motion Sheet

**Scope:** Motion specification for every transition and interaction in section 6 of the approved redesign spec (26 Dec 2026).
**Direction:** Direction B (approved 24 Dec 2026): page content glides softly while the header and footer stay anchored.
**Stack constraints:** Keep Astro `ClientRouter` (existing scripts depend on it). No animation library. Animate `transform` and `opacity` only for movement and visibility.

**Skills applied:** `emil-animations`, `css-animations`, `animation-performance`, `animation-accessibility`.

## Shared tokens

These tokens replace the blanket `240ms` transition rule in `src/styles/v2-transitions.scss` starting in Slice 1:

| Token | Value | Status | Use |
| --- | --- | --- | --- |
| `--ease-out` | `cubic-bezier(0.22, 1, 0.36, 1)` | shipped, keep | Entrances, exits, mobile menu, press feedback |
| `--ease-in-out` | `cubic-bezier(0.645, 0.045, 0.355, 1)` | proposed | Elements already on screen moving or morphing (title glide, book cover morph) |
| `--ease-sheet` | `cubic-bezier(0.32, 0.72, 0, 1)` | proposed | Large-surface overlay zoom (gallery lightbox open/close) |
| `--ease-hover` | `ease` | proposed | Pointer hover color, background, border, and opacity changes |
| `--dur-press` | `120ms` | proposed | Press feedback and fast exit chrome |
| `--dur-hover` | `150ms` | proposed | Pointer hover state changes |
| `--dur-menu-open` | `160ms` | shipped, keep | Mobile menu open |
| `--dur-menu-close` | `120ms` | shipped, keep | Mobile menu close |

## Global interaction rules

1. **Tap and click animate; keyboard activation and reduced motion are instant.** Track the last input modality (`pointerdown` vs `keydown`) so `Enter`, `Space`, `Escape`, `Ctrl/Cmd+K`, and keyboard Back/Forward set an instant flag (for example `data-motion-instant` on `<html>` during a `ClientRouter` swap) that suppresses animation to `0ms`.
2. **Skip browser-animated swipe Back/Forward.** On mobile Safari and Chrome, edge-swipe history gestures set `event.hasUAVisualTransition === true` on `popstate` (and `NavigateEvent` when supported). Skip the view transition whenever `hasUAVisualTransition` is true so the browser's own swipe animation never doubles up with our glide.
3. **Never use `transition: all`.** Always list exact properties.
4. **Never use `ease-in` for entrances, hovers, or presses.**
5. **Per-region reduced motion.** Do not keep the blanket `* { animation-duration: 0.01ms !important }` rule from the old `v2-transitions.scss`. Every animated component and view-transition group declares its own `@media (prefers-reduced-motion: reduce)` rule so state changes remain clean and focus rings or atomic theme flips are never interfered with.
6. **Gate hover to fine pointers.** Wrap all `:hover` motion in `@media (hover: hover) and (pointer: fine)` so touch devices never get sticky hover states.
7. **Interruptible controls use CSS transitions or cancellable WAAPI.** Never use uninterruptible `@keyframes` for toggles or overlays a user can reverse mid-flight.
8. **No permanent `will-change`.** Add `will-change: transform` only on an animating element if a 1px GPU hand-off shift is observed during testing, and clear it when idle.
9. **Zero layout animations.** Never animate `width`, `height`, `top`, `left`, `margin`, `padding`, `border-width`, or `box-shadow` spread. For shared-element view transitions whose old and new boxes differ in size, disable the UA `::view-transition-group` `width`/`height` morph (`animation: none`) and drive `transform` (`translate3d` + `scale`) and `opacity` directly via custom WAAPI or CSS keyframes.

## Motion table (every spec section 6 row)

Status labels follow the approved spec: **approved** and **shipped, keep** values are fixed by owner decisions; **proposed** values are set here and noted as proposed.

### 1. Page change
- **Spec status:** Approved behaviour; duration and easing **proposed** here.
- **Trigger:** Pointer tap or click on an internal route link handled by Astro `ClientRouter` (applies to `<main>` content; shell stays fixed).
- **Duration:** Outgoing content fade `120ms` (**proposed**) and incoming content fade and glide `200ms` (**proposed**) **overlap concurrently from `0ms`**, so total elapsed duration is `200ms` (within the 300ms UI ceiling, not sequential 320ms).
- **Easing:** `--ease-out` (`cubic-bezier(0.22, 1, 0.36, 1)`, **proposed**).
- **Properties:** `opacity` (`1 -> 0` outgoing; `0 -> 1` incoming) and `transform` (`translateY(8px) -> translateY(0)` incoming only; outgoing stays at `translateY(0)` so exit stays quiet). Header (`view-transition-name: site-header`) and footer (`view-transition-name: site-footer`) set `animation: none` on old and new snapshots so they never move or blink.
- **Reduced motion:** Instant (`0ms`, no opacity fade, no translate). Per spec section 6, reduced motion is instant on navigation.
- **Keyboard behaviour:** Instant (`0ms`) when navigation is activated via keyboard (`Enter` on focused link or keyboard history shortcut).
- **Swipe Back/Forward:** Skip the transition (`0ms`) when `event.hasUAVisualTransition` is `true` so mobile browser swipe navigation never plays twice.
- **Unsupported browser fallback:** Browsers without `document.startViewTransition` perform an instant DOM swap via Astro `ClientRouter` with no flash or hidden content.

### 2. Blog list to post
- **Spec status:** Approved behaviour; duration and easing **proposed** here (follows the ~250ms target in `redesign-sitewide-spec.md`).
- **Trigger:** Pointer tap or click on a post link in the `/blog` list opening `/blog/[slug]`, and Back navigation returning from `/blog/[slug]` to `/blog`. Assign `view-transition-name: post-title` dynamically only to the clicked post title immediately before swap and clear it after swap so duplicate names never exist.
- **Duration:** `250ms` open (**proposed**); `200ms` Back (**proposed**, ~20% faster exit). Surrounding `page-content` fades concurrently over `180ms` (**proposed**).
- **Easing:** `--ease-in-out` (`cubic-bezier(0.645, 0.045, 0.355, 1)`, **proposed**) on the `post-title` glide; `--ease-out` (`cubic-bezier(0.22, 1, 0.36, 1)`, **proposed**) on snapshot opacity crossfade.
- **Properties:** `transform` (`translate3d` + `scale`) and `opacity` only. Because default browser view transitions animate `width` and `height` on `::view-transition-group(post-title)` when the list heading and post `<h1>` differ in size, disable the UA group animation (`::view-transition-group(post-title) { animation: none; }`) and drive `::view-transition-old(post-title)` and `::view-transition-new(post-title)` with custom `transform`-only WAAPI keyframes (`translate3d` + `scale` from `transform-origin: top left`, computed from the measured old/new rects) plus `opacity` crossfade. (Using the browser's default `width`/`height` group morph instead would require an explicit spec section 6 exception from Ritik.)
- **Reduced motion:** Instant (`0ms`, no title glide, no content glide).
- **Keyboard behaviour:** Instant (`0ms`, Enter activation or keyboard Back skips the title glide).
- **Swipe Back/Forward:** Skip the transition (`0ms`) when `event.hasUAVisualTransition` is `true` so mobile browser swipe navigation never plays twice.
- **Unsupported browser fallback:** Instant DOM swap via `ClientRouter`; post heading renders directly in place.

### 3. List cover to book page
- **Spec status:** **Approved** (450ms open, 350ms Back, early incoming text fade, short tilted-to-flat crossfade at end of Back, instant on keyboard and reduced motion). Easing curve and sub-phase ms splits are **proposed**.
- **Trigger:** Pointer tap or click on a book row or cover in `/library` opening `/library/books/[slug]`, and pointer Back / back-link returning to `/library`. Assign `view-transition-name: book-cover` only to the active book's cover right before swap and clear after swap.
- **Duration:**
  - Open: `450ms` (**approved**) for the `book-cover` morph. Outgoing `page-content` stays viewport-anchored while fading out over `140ms`, and incoming book page text fades in from `0ms` over `200ms` (**proposed** split for approved early text fade with zero blank frames).
  - Back: `350ms` (**approved**) for the `book-cover` morph. Short crossfade from tilted book cover snapshot to flat list thumbnail runs in the final `80ms` of Back (`270ms` delay, `80ms` duration, **proposed** split for approved end-of-Back crossfade).
- **Easing:** `--ease-out` (`cubic-bezier(0.22, 1, 0.36, 1)`, **proposed**) on the `book-cover` transform morph, incoming text opacity, and tilted-to-flat opacity crossfade.
- **Properties:** `transform` (`translate3d`, `scale`, and subtle tilt on the book page plate) and `opacity` only. Disable the UA `::view-transition-group(book-cover)` `width`/`height` animation (`animation: none`) and animate `::view-transition-old(book-cover)` and `::view-transition-new(book-cover)` using custom `transform`-only WAAPI keyframes (`translate3d` + `scale` from measured old/new bounding rects) plus `opacity` crossfade so no `width`, `height`, or `box-shadow` property animates. (Relying on the browser's default `::view-transition-group` `width`/`height` morph instead would require an explicit spec section 6 exception from Ritik.)
- **Reduced motion:** Instant (`0ms`, no cover morph, no tilt crossfade, text appears immediately).
- **Keyboard behaviour:** Instant (`0ms`, Enter activation and keyboard Back skip cover morph and crossfade).
- **Swipe Back/Forward:** Skip the transition (`0ms`) when `event.hasUAVisualTransition` is `true` so mobile browser swipe navigation never plays twice.
- **Unsupported browser fallback:** Instant DOM swap via `ClientRouter`; cover displays at its resting geometry on both list and book pages.

### 4. Mobile menu
- **Spec status:** **Shipped, keep** (`160ms` open, `120ms` close). Keyboard-instant guard noted for Slice 1 alignment with spec section 6.
- **Trigger:** Tap or click on `[data-nav-toggle]` ("Menu" / "Close") at viewport width `<= 44rem`; close via scrim tap, outside pointerdown, nav link tap, viewport widening above `44rem`, or `Escape`.
- **Duration:** `160ms` open (**shipped, keep**); `120ms` close (**shipped, keep**). Backdrop scrim matches the exact `160ms` open / `120ms` close so panel and scrim move as one unit. Closed panel sets `visibility: hidden` after `120ms` so closed links leave tab order without clipping the exit.
- **Easing:** `--ease-out` (`cubic-bezier(0.22, 1, 0.36, 1)`, **shipped, keep**).
- **Properties:** Panel animates `opacity` (`0 -> 1`) and `transform` (`translateY(-6px) -> none`) plus discrete `visibility`. Scrim animates `opacity` (`0 -> 1`) plus discrete `visibility`. Driven by CSS transitions so rapid open/close taps retarget smoothly mid-flight.
- **Reduced motion:** Instant (`transition: none; transform: none;`, **shipped, keep**).
- **Keyboard behaviour:** Instant (`0ms`) when opened via `Enter`/`Space` on `[data-nav-toggle]` or closed via `Escape` (apply `data-nav-instant` in Slice 1 so keyboard open/close honors spec section 6; `Escape` always returns focus to `[data-nav-toggle]`).
- **Unsupported browser fallback:** Without JS or `@media (scripting: enabled)`, the menu toggle hides and all navigation links wrap inline in the header so every route stays reachable (already shipped). If the module script fails, the inline disclosure fallback in `BaseLayout.astro` toggles `[data-nav-open]` immediately.

### 5. Search pop-up
- **Spec status:** **Approved** (instant). Replaces the existing first-open `[data-motion]` transition in `src/components/search/_dialog.scss`.
- **Trigger:** `Ctrl+K` / `Cmd+K` shortcut or clicking a Search control.
- **Duration:** `0ms` open and close (**approved**). Result highlight movement on ArrowUp/ArrowDown is also `0ms`.
- **Easing:** None (instant).
- **Properties:** None (native `<dialog>.showModal()` and `.close()`).
- **Reduced motion:** Instant (`0ms`, identical to default).
- **Keyboard behaviour:** Instant open on `Ctrl+K` / `Cmd+K` with immediate focus in the search input; instant ArrowUp/ArrowDown selection; instant `Escape` close restoring focus to the triggering element.
- **Unsupported browser fallback:** If `<dialog>.showModal()` or the dialog module fails to load, fall back to full navigation to `/search` (already wired in `SearchShortcut.astro`).

### 6. Gallery tile to lightbox (proposed, owner phone demo)
- **Spec status:** **Proposed** ("about 300ms zoom, instant close fallback").
- **Trigger:** Pointer tap or click on a photo tile on `/photography` opening the native `<dialog>` lightbox.
- **Duration:**
  - Open: `280ms` (**proposed**) FLIP zoom from the tapped thumbnail's bounding box to the lightbox image's resting box, paired with a `280ms` backdrop opacity fade (`0 -> 1`). Lightbox chrome (top bar and caption) fades in via `opacity` over `140ms` after a `120ms` delay (**proposed**) so attention stays on the photo.
  - Close (same photo, source tile visible in viewport, not zoomed in): `200ms` (**proposed**, ~28% faster exit) reverse FLIP zoom back to the source tile with a `200ms` backdrop opacity fade (`1 -> 0`).
  - Close fallback (user stepped to another photo whose tile is off-screen, image is zoomed/panned, or closed by keyboard/Escape): `0ms` **instant close fallback** (**proposed**).
- **Easing:** `--ease-sheet` (`cubic-bezier(0.32, 0.72, 0, 1)`, **proposed**) for the image FLIP transform and backdrop fade; `--ease-out` (`cubic-bezier(0.22, 1, 0.36, 1)`, **proposed**) for chrome opacity.
- **Properties:** `transform` (`translate3d` + `scale` via Web Animations API on the lightbox image; never `width`, `height`, `top`, or `left`) and `opacity` on `::backdrop` and chrome. No animation of `backdrop-filter` blur radius. Cancel any running animation immediately if the user closes or swipes mid-open.
- **Reduced motion:** Instant (`0ms`) open and close; no FLIP zoom, no backdrop fade.
- **Keyboard behaviour:** Instant (`0ms`) open on `Enter`/`Space`, instant prev/next photo switch on `ArrowLeft`/`ArrowRight`, instant close on `Escape` returning focus to the current photo's tile. Focus remains trapped inside `<dialog>` while open.
- **Unsupported browser fallback:** If `Element.prototype.animate` is unavailable or source/target rects cannot be measured cleanly, open and close instantaneously (`0ms`). Deep-linked URLs (`#photo-...`) open directly in resting state on initial page load with `0ms` animation.

### 7. Hover and press (proposed, owner phone demo)
- **Spec status:** **Proposed** ("150ms or less").
- **Trigger:**
  - Hover: pointer hover on interactive elements (links, nav items, buttons, filter pills, gallery tiles, book/post rows), strictly gated to `@media (hover: hover) and (pointer: fine)`.
  - Press: pointer `:active` on tactile buttons and primary controls (menu toggle, theme toggle, filter pills, primary CTA buttons, lightbox icon buttons). Omitted on high-frequency inline text links and list rows.
- **Duration:** Hover `150ms` (**proposed**); press `120ms` (**proposed**). Both sit at or below the 150ms limit.
- **Easing:** Hover `--ease-hover` (`ease`, **proposed**) for color/background/border/opacity, `--ease-out` (`cubic-bezier(0.22, 1, 0.36, 1)`, **proposed**) for subtle child-icon nudges; press `--ease-out` (`cubic-bezier(0.22, 1, 0.36, 1)`, **proposed**).
- **Properties:**
  - Hover: explicit `color`, `background-color`, `border-color`, `opacity` (and optional `transform: translateX(2px)` on a child arrow icon only, keeping the parent hit area stationary to avoid flicker). Never `transition: all`, never `box-shadow` spread, never layout properties.
  - Press: `transform: scale(0.97)` on `:active` (never below `0.95`), declared on the base selector so releasing mid-press returns smoothly.
- **Reduced motion:** Instant (`transition: none; transform: none;` on `:active`). Hover color/border changes still appear immediately on fine pointers so interactive feedback remains legible without movement.
- **Keyboard behaviour:** Instant (`0ms`). `:focus-visible` outline and focus color/background states apply immediately with no transition; pressing `Enter`/`Space` does not play a scale press animation.
- **Unsupported browser fallback:** Devices or browsers without `@media (hover: hover) and (pointer: fine)` skip hover transitions cleanly with zero sticky hover states on touch; `:active` press degrades to an instant state change if transitions are unsupported.

## What stays still

The following surfaces and states must never animate (0ms, no transform, no opacity fade, no ambient loop):

1. **Header and footer shell across route transitions** (Motion Direction B: content moves, navigation chrome stays planted).
2. **Initial page load** (no hero entrance, no card stagger, no fade-in on first paint; deep-linked lightbox opens directly in resting state).
3. **Theme switching** (atomic two-frame flip via `html[data-theme-switching]` suspending transitions so light and dark tokens swap in the same frame).
4. **Focus rings (`:focus-visible`) and the skip link** (instant 2px outline with 2px offset so keyboard navigation never lags).
5. **Search pop-up and keyboard result selection** (instant open, instant close, instant arrow-key highlight).
6. **Filter switches and content state updates** (blog category filter, library filter pills, archive filter, reading counts, table horizontal scroll, code blocks).
7. **Illustrations, photographs at rest, and decorative marks** (vulture line drawings, About headshot and surrounding lines, empty states: zero idle loops, zero float, zero parallax, zero scroll-linked animation).
8. **Print and resume PDF output** (`@media print` disables all transitions and animations).

## Phone demo checklist (proposed rows for owner approval)

Before merging slices that use the two **proposed** rows, ship a private preview link for Ritik to verify on his phone:

| Row | Proposed settings to demo | What to check on phone |
| --- | --- | --- |
| **Gallery tile to lightbox** (Slice 5) | `280ms` FLIP zoom + backdrop fade (`cubic-bezier(0.32, 0.72, 0, 1)`), chrome opacity `140ms` after `120ms`; `200ms` reverse close when source tile is on-screen; `0ms` instant close fallback otherwise | Zoom feels crisp and natural at 60/120Hz; no dropped frames or flash on high-res photos; rapid open/close or swipe interrupts cleanly; closing after swiping to an off-screen photo closes cleanly without jumping |
| **Hover and press** (Slice 1+) | `120ms` `scale(0.97)` on `:active` for buttons/pills/toggles (`cubic-bezier(0.22, 1, 0.36, 1)`); `150ms` hover (`ease`) gated to `(hover: hover) and (pointer: fine)` | Tapping links, cards, and gallery tiles leaves zero sticky hover states on iOS Safari; button press feels subtle and physical without bouncing; inline text links stay calm |

## Verification gate for moving slices

For every slice that introduces or modifies motion:
- Builder runs `emil-interrupt-ui` checks (fast Back/Forward, repeated taps mid-transition, Escape mid-open), verifies reduced motion (`prefers-reduced-motion: reduce`), keyboard-instant behaviour, and records a screen capture of each transition.
- A different-family reviewer runs `review-animations`, `animation-performance`, and `animation-accessibility` and explicitly names which checks ran.
- Real-device touch smoothness, 120Hz frame pacing, and Safari view-transition / lightbox feel cannot be verified from the server and must be reported as untested until checked on the owner's phone.

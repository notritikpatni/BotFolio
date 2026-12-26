/* Library list cover <-> Book page plate transition (docs/redesign/motion.md §3).
   Approved timings: 450ms open (incoming text fades in immediately from 0ms over
   200ms while outgoing page stays viewport-anchored and fades out over 140ms),
   350ms Back (tilted-to-flat crossfade in the final 80ms: 270ms delay, 80ms dur).
   Pure transform (translate3d + scale) and opacity via WAAPI on
   ::view-transition-old/new(book-cover) and ::view-transition-old(page-content)
   using --ease-out; UA group width/height morph disabled. Instant (0ms) on
   keyboard activation, reduced motion, browser swipe Back, and unsupported
   browsers. Interruptible on rapid taps and fast Back/Forward. */

type CoverGlideDirection = "open" | "back";

interface PendingCoverGlide {
  id: number;
  slug: string;
  direction: CoverGlideDirection;
  oldRect: DOMRect;
  oldMainTop: number | null;
  viewTransition?: ViewTransition;
}

const VALID_LANGS = new Set(["all", "en", "hi"]);
const EASE_MORPH = "cubic-bezier(0.22, 1, 0.36, 1)";
const EASE_FADE = "cubic-bezier(0.22, 1, 0.36, 1)";

let bound = false;
let glideSeq = 0;
let pending: PendingCoverGlide | null = null;
let activeViewTransition: ViewTransition | null = null;
let activeSafetyTimer: number | null = null;
let activeAnimations: Animation[] = [];

const normalizePath = (pathname: string) => pathname.replace(/\/$/, "") || "/";

const isLibraryIndexPath = (pathname: string) =>
  normalizePath(pathname) === "/library";

const bookSlugFromPath = (pathname: string): string | null => {
  const clean = normalizePath(pathname);
  if (!clean.startsWith("/library/books/")) return null;
  const slug = clean.slice("/library/books/".length);
  return slug && !slug.includes("/") ? slug : null;
};

const reducedMotion = () =>
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const isHiddenInTree = (el: Element): boolean => Boolean(el.closest("[hidden]"));

const findVisibleCoverElement = (
  root: Document,
  slug: string,
): HTMLElement | null => {
  const candidates = root.querySelectorAll<HTMLElement>(
    `[data-book-cover-slug="${CSS.escape(slug)}"]`,
  );
  for (const el of candidates) {
    if (!isHiddenInTree(el)) return el;
  }
  return null;
};

const clearCoverNames = (root: Document = document) => {
  root
    .querySelectorAll<HTMLElement>("[data-cover-glide-active]")
    .forEach((el) => {
      el.style.removeProperty("view-transition-name");
      el.removeAttribute("data-cover-glide-active");
    });
};

const cancelActiveAnimations = () => {
  for (const anim of activeAnimations) {
    try {
      anim.cancel();
    } catch {
      // Ignore already-finished or invalidated pseudo-element animations.
    }
  }
  activeAnimations = [];
};

const clearSafetyTimer = () => {
  if (activeSafetyTimer !== null) {
    window.clearTimeout(activeSafetyTimer);
    activeSafetyTimer = null;
  }
};

const skipRunningTransition = (vt?: ViewTransition | null) => {
  const target = vt ?? activeViewTransition;
  if (!target) return;
  if (target === activeViewTransition) {
    activeViewTransition = null;
  }
  try {
    target.skipTransition();
  } catch {
    // Ignore already-finished or skipped ViewTransition.
  }
};

const resetGlide = () => {
  glideSeq += 1;
  clearSafetyTimer();
  const pendingVt = pending?.viewTransition ?? null;
  pending = null;
  // End any in-flight ViewTransition BEFORE removing data-cover-glide or
  // cancelling WAAPI animations so ::view-transition-new(page-content) never
  // falls back to the default fade-in and restarts from opacity: 0.
  skipRunningTransition(activeViewTransition);
  if (pendingVt && pendingVt !== activeViewTransition) {
    skipRunningTransition(pendingVt);
  }
  cancelActiveAnimations();
  clearCoverNames(document);
  document.documentElement.removeAttribute("data-cover-glide");
};

/* Pre-apply /library?lang=...&highlights=1&notes=all onto incoming document BEFORE
   swap so Back navigation restores filters with zero flash and exact thumb geometry. */
export const syncLibraryFilterOnDocument = (doc: Document, url: URL) => {
  const root = doc.querySelector<HTMLElement>("[data-library-root]");
  if (!root) return;

  const rawLang = url.searchParams.get("lang") || "all";
  const lang = VALID_LANGS.has(rawLang) ? rawLang : "all";
  const onlyHighlights = url.searchParams.get("highlights") === "1";
  const showAllNotes = url.searchParams.get("notes") === "all";

  const rows = [...root.querySelectorAll<HTMLElement>("[data-book-row]")];
  const yearGroups = [...root.querySelectorAll<HTMLElement>("[data-book-year]")];
  const emptyBox = root.querySelector<HTMLElement>("[data-library-empty]");

  let visibleCount = 0;
  for (const row of rows) {
    const matchesLang =
      lang === "all" ||
      (lang === "en" && row.dataset.bookLang === "english") ||
      (lang === "hi" && row.dataset.bookLang === "hindi");
    const matchesHl = !onlyHighlights || row.dataset.bookHasHighlights === "true";
    const visible = matchesLang && matchesHl;
    row.hidden = !visible;
    if (visible) visibleCount += 1;
  }

  for (const group of yearGroups) {
    const count = group.querySelectorAll("[data-book-row]:not([hidden])").length;
    group.hidden = count === 0;
    const countEl = group.querySelector<HTMLElement>("[data-year-count]");
    if (countEl) {
      countEl.textContent = `${count} ${count === 1 ? "book" : "books"}`;
    }
  }

  if (emptyBox) emptyBox.hidden = visibleCount > 0;

  root.querySelectorAll<HTMLAnchorElement>("[data-lang-filter]").forEach((pill) => {
    const active = pill.dataset.langFilter === lang;
    pill.classList.toggle("is-active", active);
    if (active) pill.setAttribute("aria-current", "true");
    else pill.removeAttribute("aria-current");

    const nextUrl = new URL("/library", url.origin);
    if (pill.dataset.langFilter && pill.dataset.langFilter !== "all") {
      nextUrl.searchParams.set("lang", pill.dataset.langFilter);
    }
    if (onlyHighlights) nextUrl.searchParams.set("highlights", "1");
    if (showAllNotes) nextUrl.searchParams.set("notes", "all");
    pill.href = nextUrl.pathname + nextUrl.search;
  });

  const hlPill = root.querySelector<HTMLAnchorElement>("[data-highlights-filter]");
  if (hlPill) {
    hlPill.classList.toggle("is-active", onlyHighlights);
    if (onlyHighlights) hlPill.setAttribute("aria-current", "true");
    else hlPill.removeAttribute("aria-current");

    const nextUrl = new URL("/library", url.origin);
    if (lang !== "all") nextUrl.searchParams.set("lang", lang);
    if (!onlyHighlights) nextUrl.searchParams.set("highlights", "1");
    if (showAllNotes) nextUrl.searchParams.set("notes", "all");
    hlPill.href = nextUrl.pathname + nextUrl.search;
  }

  // Reading notes progressive disclosure
  const noteRows = [...root.querySelectorAll<HTMLElement>("[data-note-row]")];
  const notesToggleWrap = root.querySelector<HTMLElement>("[data-notes-toggle-wrap]");
  if (noteRows.length > 6) {
    noteRows.forEach((row, index) => {
      row.hidden = !showAllNotes && index >= 6;
    });
    if (notesToggleWrap) notesToggleWrap.hidden = showAllNotes;
  }
};

export function bindBookCoverGlide() {
  if (bound) return;
  bound = true;

  document.addEventListener("astro:before-preparation", (event) => {
    resetGlide();

    const prep = event as Event & { from?: URL; to?: URL };
    if (!prep.from || !prep.to) return;
    if (typeof document.startViewTransition !== "function") return;
    if (
      reducedMotion() ||
      document.documentElement.hasAttribute("data-motion-instant")
    ) {
      return;
    }

    const fromList = isLibraryIndexPath(prep.from.pathname);
    const toList = isLibraryIndexPath(prep.to.pathname);
    const fromSlug = bookSlugFromPath(prep.from.pathname);
    const toSlug = bookSlugFromPath(prep.to.pathname);

    let slug: string | null = null;
    let direction: CoverGlideDirection | null = null;

    if (fromList && toSlug) {
      slug = toSlug;
      direction = "open";
    } else if (fromSlug && toList) {
      slug = fromSlug;
      direction = "back";
    }

    if (!slug || !direction) return;

    const oldEl = findVisibleCoverElement(document, slug);
    if (!oldEl) return;

    const oldRect = oldEl.getBoundingClientRect();
    const inViewport =
      oldRect.width > 0 &&
      oldRect.height > 0 &&
      oldRect.bottom > 0 &&
      oldRect.top < window.innerHeight;
    if (!inViewport) return;

    const id = ++glideSeq;
    oldEl.style.viewTransitionName = "book-cover";
    oldEl.setAttribute("data-cover-glide-active", "");
    document.documentElement.setAttribute("data-cover-glide", direction);

    const oldMain = document.querySelector<HTMLElement>("main");
    const oldMainTop = oldMain ? oldMain.getBoundingClientRect().top : null;

    pending = { id, slug, direction, oldRect, oldMainTop };
  });

  document.addEventListener("astro:before-swap", (event) => {
    const swap = event as Event & {
      to?: URL;
      newDocument?: Document;
      viewTransition?: ViewTransition;
    };

    if (swap.to && swap.newDocument && isLibraryIndexPath(swap.to.pathname)) {
      syncLibraryFilterOnDocument(swap.newDocument, swap.to);
    }

    if (!pending || !swap.newDocument) return;

    if (
      reducedMotion() ||
      document.documentElement.hasAttribute("data-motion-instant") ||
      swap.newDocument.documentElement.hasAttribute("data-motion-instant")
    ) {
      resetGlide();
      return;
    }

    clearCoverNames(swap.newDocument);
    const newEl = findVisibleCoverElement(swap.newDocument, pending.slug);
    if (!newEl) {
      resetGlide();
      return;
    }

    newEl.style.viewTransitionName = "book-cover";
    newEl.setAttribute("data-cover-glide-active", "");
    swap.newDocument.documentElement.setAttribute(
      "data-cover-glide",
      pending.direction,
    );
    pending.viewTransition = swap.viewTransition;
    activeViewTransition = swap.viewTransition ?? null;
  });

  document.addEventListener("astro:after-swap", () => {
    const current = pending;
    pending = null;
    if (!current) return;

    const vt = current.viewTransition;
    const cleanup = () => {
      if (current.id !== glideSeq) return;
      clearSafetyTimer();
      if (vt && activeViewTransition === vt) {
        skipRunningTransition(vt);
      }
      cancelActiveAnimations();
      clearCoverNames(document);
      document.documentElement.removeAttribute("data-cover-glide");
    };

    const newEl = findVisibleCoverElement(document, current.slug);
    if (
      !vt ||
      !newEl ||
      reducedMotion() ||
      document.documentElement.hasAttribute("data-motion-instant")
    ) {
      cleanup();
      return;
    }

    let newRect = newEl.getBoundingClientRect();
    let visibleTarget =
      newRect.width > 0 &&
      newRect.height > 0 &&
      newRect.bottom > -40 &&
      newRect.top < window.innerHeight + 40;

    if (!visibleTarget && current.direction === "back" && newRect.width > 0 && newRect.height > 0) {
      newEl.scrollIntoView({ block: "center", behavior: "instant" as ScrollBehavior });
      newRect = newEl.getBoundingClientRect();
      visibleTarget =
        newRect.bottom > -40 && newRect.top < window.innerHeight + 40;
    }

    if (!visibleTarget) {
      cleanup();
      return;
    }

    const dx = current.oldRect.left - newRect.left;
    const dy = current.oldRect.top - newRect.top;
    const sx = Math.min(Math.max(current.oldRect.width / newRect.width, 0.12), 8);
    const sy = Math.min(Math.max(current.oldRect.height / newRect.height, 0.12), 8);
    const invSx = 1 / sx;
    const invSy = 1 / sy;
    const isOpen = current.direction === "open";
    const duration = isOpen ? 450 : 350;

    const newMain = document.querySelector<HTMLElement>("main");
    const mainOffsetY =
      current.oldMainTop !== null && newMain
        ? current.oldMainTop - newMain.getBoundingClientRect().top
        : 0;

    vt.ready
      .then(() => {
        if (
          current.id !== glideSeq ||
          reducedMotion() ||
          document.documentElement.hasAttribute("data-motion-instant")
        ) {
          return;
        }
        const root = document.documentElement;
        const pageOutAnim = root.animate(
          [
            {
              transform: `translate3d(0px, ${mainOffsetY}px, 0)`,
              opacity: 1,
            },
            {
              transform: `translate3d(0px, ${mainOffsetY}px, 0)`,
              opacity: 0,
            },
          ],
          {
            duration: 140,
            easing: EASE_FADE,
            fill: "both",
            pseudoElement: "::view-transition-old(page-content)",
          },
        );

        if (isOpen) {
          // Open (450ms): flat list thumb morphs up into tilted book cover.
          activeAnimations = [
            pageOutAnim,
            root.animate(
              [
                { transform: `translate3d(${dx}px, ${dy}px, 0) scale(1, 1)` },
                { transform: `translate3d(0px, 0px, 0) scale(${invSx}, ${invSy})` },
              ],
              {
                duration,
                easing: EASE_MORPH,
                fill: "both",
                pseudoElement: "::view-transition-old(book-cover)",
              },
            ),
            root.animate([{ opacity: 1 }, { opacity: 0 }], {
              duration: 160,
              easing: EASE_FADE,
              fill: "both",
              pseudoElement: "::view-transition-old(book-cover)",
            }),
            root.animate(
              [
                { transform: `translate3d(${dx}px, ${dy}px, 0) scale(${sx}, ${sy})` },
                { transform: "translate3d(0px, 0px, 0) scale(1, 1)" },
              ],
              {
                duration,
                easing: EASE_MORPH,
                fill: "both",
                pseudoElement: "::view-transition-new(book-cover)",
              },
            ),
            root.animate([{ opacity: 0 }, { opacity: 1 }], {
              duration: 140,
              easing: EASE_FADE,
              fill: "both",
              pseudoElement: "::view-transition-new(book-cover)",
            }),
          ];
        } else {
          // Back (350ms): tilted cover glides back to list slot, with short
          // tilted-to-flat crossfade in the final 80ms (270ms delay, 80ms dur).
          activeAnimations = [
            pageOutAnim,
            root.animate(
              [
                { transform: `translate3d(${dx}px, ${dy}px, 0) scale(1, 1)` },
                { transform: `translate3d(0px, 0px, 0) scale(${invSx}, ${invSy})` },
              ],
              {
                duration,
                easing: EASE_MORPH,
                fill: "both",
                pseudoElement: "::view-transition-old(book-cover)",
              },
            ),
            root.animate([{ opacity: 1 }, { opacity: 0 }], {
              delay: 270,
              duration: 80,
              easing: EASE_FADE,
              fill: "both",
              pseudoElement: "::view-transition-old(book-cover)",
            }),
            root.animate(
              [
                { transform: `translate3d(${dx}px, ${dy}px, 0) scale(${sx}, ${sy})` },
                { transform: "translate3d(0px, 0px, 0) scale(1, 1)" },
              ],
              {
                duration,
                easing: EASE_MORPH,
                fill: "both",
                pseudoElement: "::view-transition-new(book-cover)",
              },
            ),
            root.animate([{ opacity: 0 }, { opacity: 1 }], {
              delay: 270,
              duration: 80,
              easing: EASE_FADE,
              fill: "both",
              pseudoElement: "::view-transition-new(book-cover)",
            }),
          ];
        }

        clearSafetyTimer();
        activeSafetyTimer = window.setTimeout(cleanup, duration + 250);
      })
      .catch(() => {
        // Transition was skipped or interrupted; cleanup runs in finished.finally.
      });

    vt.finished
      .finally(() => {
        cleanup();
      })
      .catch(() => {});
  });

  document.addEventListener("astro:page-load", () => {
    if (!pending && activeAnimations.length === 0) {
      clearCoverNames(document);
      document.documentElement.removeAttribute("data-cover-glide");
    }
  });
}

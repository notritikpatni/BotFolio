/* Blog list <-> Post title glide (docs/redesign/motion.md §2).
   Pure transform (translate3d + uniform scale) and opacity via WAAPI on
   ::view-transition-old/new(post-title); UA group width/height morph disabled.
   Instant (0ms) on keyboard activation, reduced motion, browser swipe Back,
   and unsupported browsers. Interruptible on rapid taps and fast Back/Forward. */

type GlideDirection = "open" | "back";

interface PendingGlide {
  id: number;
  slug: string;
  direction: GlideDirection;
  oldRect: DOMRect;
  oldFontSize: number;
  viewTransition?: ViewTransition;
}

const VALID_BLOG_CATEGORIES = new Set(["all", "blog", "reading", "newsletter"]);
const EASE_GLIDE = "cubic-bezier(0.645, 0.045, 0.355, 1)";
const EASE_FADE = "cubic-bezier(0.22, 1, 0.36, 1)";

let bound = false;
let glideSeq = 0;
let pending: PendingGlide | null = null;
let activeAnimations: Animation[] = [];

const normalizePath = (pathname: string) => pathname.replace(/\/$/, "") || "/";

const blogSlugFromPath = (pathname: string): string | null => {
  const clean = normalizePath(pathname);
  if (!clean.startsWith("/blog/")) return null;
  const slug = clean.slice("/blog/".length);
  return slug && !slug.includes("/") ? slug : null;
};

const isBlogIndexPath = (pathname: string) => normalizePath(pathname) === "/blog";

const reducedMotion = () =>
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const isHiddenInTree = (el: Element): boolean => Boolean(el.closest("[hidden]"));

const findVisibleTitleElement = (root: Document, slug: string): HTMLElement | null => {
  const candidates = root.querySelectorAll<HTMLElement>(
    `[data-post-title-slug="${CSS.escape(slug)}"]`,
  );
  for (const el of candidates) {
    if (!isHiddenInTree(el)) return el;
  }
  return null;
};

const clearTitleNames = (root: Document = document) => {
  root.querySelectorAll<HTMLElement>("[data-title-glide-active]").forEach((el) => {
    el.style.removeProperty("view-transition-name");
    el.removeAttribute("data-title-glide-active");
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

const resetGlide = () => {
  glideSeq += 1;
  cancelActiveAnimations();
  clearTitleNames(document);
  document.documentElement.removeAttribute("data-title-glide");
  pending = null;
};

/* Apply /blog?category=... filter directly onto incoming document BEFORE swap
   so Back navigation restores filter state with zero flash and exact title geometry. */
const syncBlogFilterOnDocument = (doc: Document, url: URL) => {
  const raw = url.searchParams.get("category") || "all";
  const category = VALID_BLOG_CATEGORIES.has(raw) ? raw : "all";
  const filters = [...doc.querySelectorAll<HTMLElement>("[data-blog-filter]")];
  const cards = [...doc.querySelectorAll<HTMLElement>("[data-blog-card-category]")];
  if (!filters.length || !cards.length) return;

  const featured = doc.querySelector<HTMLElement>("[data-blog-featured]");
  const years = [...doc.querySelectorAll<HTMLElement>("[data-blog-year]")];
  const empty = doc.querySelector<HTMLElement>("[data-blog-empty]");

  const showFeatured = Boolean(featured) && category === "all";
  if (featured) featured.hidden = !showFeatured;

  let visibleCount = showFeatured ? 1 : 0;
  cards.forEach((card) => {
    const isDup = card.dataset.blogFeaturedDup === "true";
    const matches =
      category === "all" ? !isDup : card.dataset.blogCardCategory === category;
    card.hidden = !matches;
    if (matches) visibleCount += 1;
  });

  years.forEach((year) => {
    year.hidden = !year.querySelector("[data-blog-card-category]:not([hidden])");
  });

  if (empty) empty.hidden = visibleCount > 0;

  filters.forEach((filter) => {
    const active = filter.dataset.blogFilter === category;
    filter.classList.toggle("is-active", active);
    if (active) filter.setAttribute("aria-current", "page");
    else filter.removeAttribute("aria-current");
  });
};

export function bindPostTitleGlide() {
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

    const fromBlogList = isBlogIndexPath(prep.from.pathname);
    const toBlogList = isBlogIndexPath(prep.to.pathname);
    const fromSlug = blogSlugFromPath(prep.from.pathname);
    const toSlug = blogSlugFromPath(prep.to.pathname);

    let slug: string | null = null;
    let direction: GlideDirection | null = null;

    if (fromBlogList && toSlug) {
      slug = toSlug;
      direction = "open";
    } else if (fromSlug && toBlogList) {
      slug = fromSlug;
      direction = "back";
    }

    if (!slug || !direction) return;

    const oldEl = findVisibleTitleElement(document, slug);
    if (!oldEl) return;

    const oldRect = oldEl.getBoundingClientRect();
    const inViewport =
      oldRect.width > 0 &&
      oldRect.height > 0 &&
      oldRect.bottom > 0 &&
      oldRect.top < window.innerHeight;
    if (!inViewport) return;

    const id = ++glideSeq;
    const oldFontSize = Number.parseFloat(getComputedStyle(oldEl).fontSize) || 24;
    oldEl.style.viewTransitionName = "post-title";
    oldEl.setAttribute("data-title-glide-active", "");
    document.documentElement.setAttribute("data-title-glide", direction);

    pending = { id, slug, direction, oldRect, oldFontSize };
  });

  document.addEventListener("astro:before-swap", (event) => {
    const swap = event as Event & {
      to?: URL;
      newDocument?: Document;
      viewTransition?: ViewTransition;
    };

    if (swap.to && swap.newDocument && isBlogIndexPath(swap.to.pathname)) {
      syncBlogFilterOnDocument(swap.newDocument, swap.to);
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

    clearTitleNames(swap.newDocument);
    const newEl = findVisibleTitleElement(swap.newDocument, pending.slug);
    if (!newEl) {
      resetGlide();
      return;
    }

    newEl.style.viewTransitionName = "post-title";
    newEl.setAttribute("data-title-glide-active", "");
    swap.newDocument.documentElement.setAttribute(
      "data-title-glide",
      pending.direction,
    );
    pending.viewTransition = swap.viewTransition;
  });

  document.addEventListener("astro:after-swap", () => {
    const current = pending;
    pending = null;
    if (!current) return;

    const cleanup = () => {
      if (current.id !== glideSeq) return;
      cancelActiveAnimations();
      clearTitleNames(document);
      document.documentElement.removeAttribute("data-title-glide");
    };

    const vt = current.viewTransition;
    const newEl = findVisibleTitleElement(document, current.slug);
    if (!vt || !newEl || reducedMotion() || document.documentElement.hasAttribute("data-motion-instant")) {
      cleanup();
      return;
    }

    const newRect = newEl.getBoundingClientRect();
    const visibleTarget =
      newRect.width > 0 &&
      newRect.height > 0 &&
      newRect.bottom > -40 &&
      newRect.top < window.innerHeight + 40;

    if (!visibleTarget) {
      cleanup();
      return;
    }

    const newFontSize = Number.parseFloat(getComputedStyle(newEl).fontSize) || 24;
    const dx = current.oldRect.left - newRect.left;
    const dy = current.oldRect.top - newRect.top;
    const scale = Math.min(Math.max(current.oldFontSize / newFontSize, 0.5), 2);
    const inverseScale = 1 / scale;
    const duration = current.direction === "open" ? 250 : 200;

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
        activeAnimations = [
          root.animate(
            [
              { transform: `translate3d(${dx}px, ${dy}px, 0) scale(1)` },
              { transform: `translate3d(0px, 0px, 0) scale(${inverseScale})` },
            ],
            {
              duration,
              easing: EASE_GLIDE,
              fill: "both",
              pseudoElement: "::view-transition-old(post-title)",
            },
          ),
          root.animate([{ opacity: 1 }, { opacity: 0 }], {
            duration: Math.round(duration * 0.72),
            easing: EASE_FADE,
            fill: "both",
            pseudoElement: "::view-transition-old(post-title)",
          }),
          root.animate(
            [
              { transform: `translate3d(${dx}px, ${dy}px, 0) scale(${scale})` },
              { transform: "translate3d(0px, 0px, 0) scale(1)" },
            ],
            {
              duration,
              easing: EASE_GLIDE,
              fill: "both",
              pseudoElement: "::view-transition-new(post-title)",
            },
          ),
          root.animate([{ opacity: 0 }, { opacity: 1 }], {
            duration: Math.round(duration * 0.85),
            easing: EASE_FADE,
            fill: "both",
            pseudoElement: "::view-transition-new(post-title)",
          }),
        ];
      })
      .catch(() => {
        // Transition was skipped or interrupted; cleanup runs in finished.finally.
      });

    vt.finished.finally(cleanup).catch(() => {});
  });
}

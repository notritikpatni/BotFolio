import type { GalleryDialogImage } from "./photographyLightbox.types";
import type { LightboxController } from "./photographyLightbox.client";

let cachedManifestPromise: Promise<GalleryDialogImage[]> | null = null;
let cachedModulePromise:
  | Promise<typeof import("./photographyLightbox.client")>
  | null = null;

function loadManifest(url: string): Promise<GalleryDialogImage[]> {
  if (!cachedManifestPromise) {
    cachedManifestPromise = fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`Manifest HTTP ${res.status}`);
        return res.json() as Promise<GalleryDialogImage[]>;
      })
      .catch((err) => {
        cachedManifestPromise = null;
        throw err;
      });
  }
  return cachedManifestPromise;
}

function loadLightboxModule() {
  if (!cachedModulePromise) {
    cachedModulePromise = import("./photographyLightbox.client").catch((err) => {
      cachedModulePromise = null;
      throw err;
    });
  }
  return cachedModulePromise;
}

function bindCategoryNav(root: HTMLElement, signal: AbortSignal) {
  const links = Array.from(
    root.querySelectorAll<HTMLAnchorElement>("[data-cat-link]"),
  );
  if (links.length === 0) return;

  const catBar = root.querySelector<HTMLElement>(".cat-bar");
  const header = document.querySelector<HTMLElement>(".base-layout__header");

  const sectionIds = links
    .map((link) => link.getAttribute("href")?.replace(/^#/, "") ?? "")
    .filter(Boolean);
  const sections = sectionIds
    .map((id) => document.getElementById(id))
    .filter((el): el is HTMLElement => Boolean(el));
  if (sections.length === 0) return;

  const setActive = (id: string) => {
    for (const link of links) {
      const active = link.getAttribute("href") === `#${id}`;
      link.classList.toggle("is-current", active);
      if (active) {
        link.setAttribute("aria-current", "true");
      } else {
        link.removeAttribute("aria-current");
      }
    }
  };

  /* Measure live sticky header + category bar height so anchor scroll targets,
     sticky bar offset, and active-section highlighting stay accurate at 200% text. */
  const measureStickyHeights = () => {
    const headerH = header?.offsetHeight ?? 70;
    const barH = catBar?.offsetHeight ?? 56;
    document.documentElement.style.setProperty("--header-h", `${headerH}px`);
    root.style.setProperty("--gal-bar-h", `${barH}px`);
    return { headerH, barH, total: headerH + barH };
  };

  const syncActiveFromScroll = () => {
    const { total } = measureStickyHeights();
    const atBottom =
      window.scrollY > 0 &&
      window.scrollY + window.innerHeight >=
        document.documentElement.scrollHeight - 4;
    if (atBottom) {
      setActive(sections[sections.length - 1].id);
      return;
    }

    const threshold = total + 40;
    let currentId = sections[0].id;
    for (const sec of sections) {
      if (sec.getBoundingClientRect().top <= threshold) {
        currentId = sec.id;
      } else {
        break;
      }
    }
    setActive(currentId);
  };

  let rafId = 0;
  const scheduleSync = () => {
    if (rafId) return;
    rafId = window.requestAnimationFrame(() => {
      rafId = 0;
      syncActiveFromScroll();
    });
  };

  for (const link of links) {
    link.addEventListener(
      "click",
      () => {
        measureStickyHeights();
        const id = link.getAttribute("href")?.replace(/^#/, "");
        if (id) setActive(id);
      },
      { signal },
    );
  }

  window.addEventListener("scroll", scheduleSync, { passive: true, signal });
  window.addEventListener("resize", scheduleSync, { passive: true, signal });
  window.addEventListener("hashchange", scheduleSync, { signal });
  signal.addEventListener(
    "abort",
    () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    },
    { once: true },
  );

  syncActiveFromScroll();
}

function initGalleryPage(): (() => void) | undefined {
  const root = document.querySelector<HTMLElement>("[data-gallery-root]");
  if (!root || root.dataset.galleryBooted === "true") return;

  const manifestUrl = root.dataset.galleryManifest;
  if (!manifestUrl) return;

  const lifecycle = new AbortController();
  const { signal } = lifecycle;
  root.dataset.galleryBooted = "true";

  bindCategoryNav(root, signal);

  let controller: LightboxController | null = null;
  let bootPromise: Promise<LightboxController | null> | null = null;
  let pendingOpen: {
    index: number;
    trigger: HTMLElement | null;
    instant: boolean;
  } | null = null;

  const ensureController = (): Promise<LightboxController | null> => {
    if (controller) return Promise.resolve(controller);
    if (!bootPromise) {
      bootPromise = Promise.all([
        loadManifest(manifestUrl),
        loadLightboxModule(),
      ])
        .then(([items, mod]) => {
          if (signal.aborted) return null;
          controller = mod.initPhotographyLightbox(root, items) ?? null;
          return controller;
        })
        .catch(() => {
          bootPromise = null;
          const status = root.querySelector<HTMLElement>(
            "[data-gallery-open-status]",
          );
          if (status) {
            status.hidden = false;
            status.textContent = "Could not open gallery. Try again.";
          }
          return null;
        });
    }
    return bootPromise;
  };

  root.addEventListener(
    "click",
    (event) => {
      const target = event.target;
      const trigger =
        target instanceof Element
          ? target.closest<HTMLElement>("[data-gallery-trigger]")
          : null;
      if (!trigger) return;

      const index = Number(trigger.getAttribute("data-gallery-index"));
      if (Number.isNaN(index)) return;

      const instant =
        event.detail === 0 ||
        document.documentElement.dataset.inputModality === "keyboard";

      if (controller) {
        controller.openIndex(index, trigger, { instant, history: "push" });
        return;
      }

      pendingOpen = { index, trigger, instant };
      void ensureController().then((ctrl) => {
        if (!ctrl || signal.aborted || !pendingOpen) return;
        const req = pendingOpen;
        pendingOpen = null;
        ctrl.openIndex(req.index, req.trigger, {
          instant: req.instant,
          history: "push",
        });
      });
    },
    { signal },
  );

  const sectionIds = new Set(
    Array.from(root.querySelectorAll<HTMLElement>("section[id]")).map(
      (s) => s.id,
    ),
  );

  const hasFrameHash = () => {
    const hash = window.location.hash.slice(1);
    return Boolean(hash) && !sectionIds.has(hash);
  };

  if (hasFrameHash()) {
    void ensureController().then((ctrl) => {
      if (!ctrl || signal.aborted) return;
      ctrl.openFromHash();
    });
  }

  window.addEventListener(
    "popstate",
    () => {
      if (!controller && hasFrameHash()) {
        void ensureController().then((ctrl) => {
          if (!ctrl || signal.aborted) return;
          ctrl.openFromHash();
        });
      }
    },
    { signal },
  );

  return () => {
    lifecycle.abort();
    pendingOpen = null;
    controller?.destroy();
    controller = null;
    bootPromise = null;
    delete root.dataset.galleryBooted;
  };
}

let activeTeardown: (() => void) | undefined;
let bound = false;

export function bindGalleryPage() {
  if (bound) return;
  bound = true;

  const mount = () => {
    activeTeardown?.();
    activeTeardown = initGalleryPage();
  };

  document.addEventListener("astro:page-load", mount);
  document.addEventListener("astro:before-swap", () => {
    activeTeardown?.();
    activeTeardown = undefined;
  });
}

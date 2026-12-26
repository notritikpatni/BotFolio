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

  const sectionIds = links
    .map((link) => link.getAttribute("href")?.replace(/^#/, "") ?? "")
    .filter(Boolean);
  const sections = sectionIds
    .map((id) => document.getElementById(id))
    .filter((el): el is HTMLElement => Boolean(el));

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

  for (const link of links) {
    link.addEventListener(
      "click",
      () => {
        const id = link.getAttribute("href")?.replace(/^#/, "");
        if (id) setActive(id);
      },
      { signal },
    );
  }

  if (typeof IntersectionObserver !== "function" || sections.length === 0) {
    return;
  }

  const visibleRatios = new Map<string, number>();
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        visibleRatios.set(
          entry.target.id,
          entry.isIntersecting ? entry.intersectionRatio : 0,
        );
      }
      let bestId = "";
      let bestScore = -1;
      for (const id of sectionIds) {
        const score = visibleRatios.get(id) ?? 0;
        if (score > bestScore && score > 0) {
          bestScore = score;
          bestId = id;
        }
      }
      if (bestId) setActive(bestId);
    },
    { rootMargin: "-140px 0px -55% 0px", threshold: [0, 0.1, 0.25, 0.5] },
  );

  for (const sec of sections) observer.observe(sec);
  signal.addEventListener("abort", () => observer.disconnect(), { once: true });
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

      if (trigger instanceof HTMLAnchorElement) {
        if (
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        ) {
          return;
        }
        event.preventDefault();
      }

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

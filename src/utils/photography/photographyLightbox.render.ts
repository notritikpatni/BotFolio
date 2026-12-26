import type {
  GalleryDialogImage,
  GalleryElements,
  GalleryLightboxMetadata,
} from "./photographyLightbox.types";

const LIGHTBOX_SIZES = "92vw";

export type LightboxRenderState = {
  activeIndex: number;
  activeTag: string | null;
};

type RenderContext = {
  images: GalleryDialogImage[];
  elements: GalleryElements;
  state: LightboxRenderState;
  onImageState?: (state: "loading" | "loaded" | "error") => void;
  onNavigate?: (index: number, options?: { instant?: boolean }) => void;
};

export function createLightboxRenderer({
  images,
  elements,
  state,
  onImageState,
  onNavigate,
}: RenderContext) {
  const {
    imageElement,
    placeholderElement,
    frameElement,
    counterElement,
    hashElement,
    titleElement,
    captionMetaElement,
    loadingElement,
    errorElement,
    errorNextButton,
    closeButton,
    metadataListElement,
    tagsSectionElement,
    tagListElement,
    relatedSectionElement,
    relatedTitleElement,
    relatedGridElement,
    previousButton,
    nextButton,
  } = elements;

  const renderMetadata = (metadata: GalleryLightboxMetadata) => {
    metadataListElement.replaceChildren();

    const entries = [
      ["Category", metadata.category],
      ["Date", metadata.dateDisplay],
      ["Camera", metadata.camera],
      ["Lens", metadata.lens],
      ["Exposure", metadata.exposure],
    ] as const;

    for (const [label, value] of entries) {
      if (!value) continue;
      const term = document.createElement("dt");
      term.textContent = label;
      const description = document.createElement("dd");
      description.textContent = value;
      metadataListElement.append(term, description);
    }
  };

  const renderCaption = (image: GalleryDialogImage) => {
    const parts = [
      image.dateDisplay || undefined,
      ...image.exposureParts,
    ].filter((part): part is string => Boolean(part));

    captionMetaElement.replaceChildren(
      ...parts.map((text) => {
        const span = document.createElement("span");
        span.textContent = text;
        return span;
      }),
    );
  };

  const preloaded = new Set<number>();
  const preloadNeighbors = (index: number) => {
    for (const offset of [-1, 1]) {
      const neighborIndex = index + offset;
      if (neighborIndex < 0 || neighborIndex >= images.length) continue;
      if (preloaded.has(neighborIndex)) continue;
      const neighbor = images[neighborIndex];
      if (!neighbor) continue;

      preloaded.add(neighborIndex);
      const preload = new Image();
      preload.decoding = "async";
      preload.sizes = LIGHTBOX_SIZES;
      preload.srcset = neighbor.srcSet;
      preload.src = neighbor.src;
    }
  };

  const renderRelated = (image: GalleryDialogImage, tag: string | null) => {
    const related = tag
      ? images
          .filter((item) => item.index !== image.index && item.tags.includes(tag))
          .slice(0, 3)
      : images
          .filter((item) => item.index !== image.index && item.category === image.category)
          .slice(0, 3);

    state.activeTag = tag;
    relatedGridElement.replaceChildren();

    if (related.length === 0) {
      relatedSectionElement.hidden = true;
      relatedTitleElement.textContent = "";
      return;
    }

    relatedTitleElement.textContent = tag
      ? `More with ${tag}`
      : `More in ${image.category}`;
    relatedSectionElement.hidden = false;

    for (const item of related) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "lb-rel-btn";
      button.setAttribute("aria-label", `Open ${item.title}`);

      const img = document.createElement("img");
      img.src = item.thumbSrc;
      img.alt = item.alt;
      img.decoding = "async";
      img.loading = "lazy";

      button.append(img);
      button.addEventListener("click", () => {
        (onNavigate ?? ((idx) => renderImage(idx)))(item.index, { instant: true });
      });
      relatedGridElement.append(button);
    }
  };

  const renderTags = (image: GalleryDialogImage) => {
    tagListElement.replaceChildren();

    if (image.tags.length === 0) {
      tagsSectionElement.hidden = true;
      renderRelated(image, null);
      return;
    }

    tagsSectionElement.hidden = false;

    for (const tag of image.tags) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "lb-tag";
      button.textContent = tag;
      button.setAttribute("aria-pressed", String(state.activeTag === tag));
      button.addEventListener("click", () => {
        const nextTag = state.activeTag === tag ? null : tag;
        renderRelated(image, nextTag);
        renderTags(image);
      });
      tagListElement.append(button);
    }
  };

  let currentRequest: symbol | undefined;

  const setNavBounds = (index: number) => {
    const atStart = index <= 0;
    const atEnd = index >= images.length - 1;
    previousButton.setAttribute("aria-disabled", String(atStart));
    nextButton.setAttribute("aria-disabled", String(atEnd));
    errorNextButton.hidden = atEnd;
  };

  const renderImage = (
    index: number,
    options: { instant?: boolean; forceReload?: boolean; previewSrc?: string } = {},
  ) => {
    const image = images[index];
    if (!image) return;

    state.activeIndex = index;
    const requestToken = Symbol("gallery-image-request");
    currentRequest = requestToken;

    placeholderElement.hidden = true;
    placeholderElement.classList.remove("is-visible");
    placeholderElement.removeAttribute("src");
    if (!errorElement.hidden && errorElement.contains(document.activeElement)) {
      closeButton.focus({ preventScroll: true });
    }
    errorElement.hidden = true;

    frameElement.style.setProperty("--lb-image-width", `${image.width}px`);
    frameElement.style.setProperty("--lb-image-ratio", `${image.width / image.height}`);

    /* Update text chrome immediately so counter, hash, title, and bounds stay
       in sync on rapid taps or keyboard stepping. */
    counterElement.textContent = `${index + 1} / ${images.length}`;
    hashElement.textContent = `#${image.slug}`;
    titleElement.textContent = image.title;
    renderCaption(image);
    renderMetadata(image.metadata);

    const activeTag =
      state.activeTag && image.tags.includes(state.activeTag)
        ? state.activeTag
        : null;
    renderRelated(image, activeTag);
    renderTags(image);
    setNavBounds(index);

    const swapIn = () => {
      if (currentRequest !== requestToken) return;
      loadingElement.hidden = true;
      errorElement.hidden = true;
      imageElement.classList.remove("is-swapping", "is-instant");
      preloadNeighbors(index);
    };

    onImageState?.("loading");
    imageElement.classList.toggle("is-instant", Boolean(options.instant));
    imageElement.classList.add("is-swapping");

    const srcUrl = options.forceReload
      ? `${image.src}${image.src.includes("?") ? "&" : "?"}retry=${Date.now()}`
      : image.src;
    imageElement.sizes = LIGHTBOX_SIZES;
    imageElement.srcset = options.forceReload ? "" : image.srcSet;
    imageElement.src = srcUrl;
    imageElement.width = image.width;
    imageElement.height = image.height;
    imageElement.alt = image.alt;

    if (!options.forceReload && imageElement.complete && imageElement.naturalWidth > 0) {
      swapIn();
      onImageState?.("loaded");
      return;
    }

    placeholderElement.width = image.width;
    placeholderElement.height = image.height;
    placeholderElement.src = options.previewSrc || image.thumbSrc;
    placeholderElement.hidden = false;
    placeholderElement.classList.add("is-visible");
    loadingElement.hidden = Boolean(options.previewSrc);

    const onReady = (event: Event) => {
      imageElement.removeEventListener("load", onReady);
      imageElement.removeEventListener("error", onReady);
      if (currentRequest !== requestToken) return;

      placeholderElement.classList.remove("is-visible");
      loadingElement.hidden = true;

      if (event.type === "error") {
        placeholderElement.hidden = true;
        imageElement.classList.add("is-swapping");
        errorElement.hidden = false;
        onImageState?.("error");
        return;
      }

      swapIn();
      onImageState?.("loaded");
    };

    imageElement.addEventListener("load", onReady);
    imageElement.addEventListener("error", onReady);
  };

  return { renderImage };
}

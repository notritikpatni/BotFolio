export type GalleryLightboxMetadata = {
  date?: string;
  dateDisplay?: string;
  camera?: string;
  lens?: string;
  exposure?: string;
  category: string;
};

export type GalleryDialogImage = {
  index: number;
  /* Deep-link id: /photography#<slug> opens this frame. */
  slug: string;
  title: string;
  alt: string;
  category: string;
  date: string;
  dateDisplay: string;
  src: string;
  srcSet: string;
  thumbSrc: string;
  width: number;
  height: number;
  exposureParts: string[];
  metadata: GalleryLightboxMetadata;
  tags: string[];
};

export type GalleryElements = {
  dialog: HTMLDialogElement;
  lightboxShell: HTMLElement;
  backdropElement: HTMLElement;
  topbarElement: HTMLElement;
  captionElement: HTMLElement;
  triggers: HTMLElement[];
  imageElement: HTMLImageElement;
  placeholderElement: HTMLImageElement;
  counterElement: HTMLElement;
  hashElement: HTMLElement;
  titleElement: HTMLElement;
  captionMetaElement: HTMLElement;
  loadingElement: HTMLElement;
  errorElement: HTMLElement;
  retryButton: HTMLButtonElement;
  errorNextButton: HTMLButtonElement;
  metadataElement: HTMLElement;
  metadataListElement: HTMLElement;
  tagsSectionElement: HTMLElement;
  tagListElement: HTMLElement;
  relatedSectionElement: HTMLElement;
  relatedTitleElement: HTMLElement;
  relatedGridElement: HTMLElement;
  metadataToggle: HTMLButtonElement;
  metadataCloseButton: HTMLButtonElement;
  metadataScrim: HTMLElement;
  fullscreenToggle: HTMLButtonElement;
  closeButton: HTMLButtonElement;
  previousButton: HTMLButtonElement;
  nextButton: HTMLButtonElement;
  frameElement: HTMLElement;
};

export function resolveElements(root: HTMLElement): GalleryElements | null {
  const dialog = root.querySelector("[data-gallery-dialog]");
  const lightboxShell = root.querySelector("[data-gallery-shell]");
  const backdropElement = root.querySelector("[data-gallery-backdrop]");
  const topbarElement = root.querySelector("[data-gallery-topbar]");
  const captionElement = root.querySelector("[data-gallery-caption]");
  const triggers = Array.from(root.querySelectorAll<HTMLElement>("[data-gallery-trigger]"));
  const imageElement = root.querySelector("[data-gallery-image]");
  const placeholderElement = root.querySelector("[data-gallery-placeholder]");
  const counterElement = root.querySelector("[data-gallery-counter]");
  const hashElement = root.querySelector("[data-gallery-hash]");
  const titleElement = root.querySelector("[data-gallery-title]");
  const captionMetaElement = root.querySelector("[data-gallery-caption-meta]");
  const loadingElement = root.querySelector("[data-gallery-loading]");
  const errorElement = root.querySelector("[data-gallery-error]");
  const retryButton = root.querySelector("[data-gallery-retry]");
  const errorNextButton = root.querySelector("[data-gallery-error-next]");
  const metadataElement = root.querySelector("[data-gallery-metadata]");
  const metadataListElement = root.querySelector("[data-gallery-metadata-list]");
  const tagsSectionElement = root.querySelector("[data-gallery-tags-section]");
  const tagListElement = root.querySelector("[data-gallery-tag-list]");
  const relatedSectionElement = root.querySelector("[data-gallery-related]");
  const relatedTitleElement = root.querySelector("[data-gallery-related-title]");
  const relatedGridElement = root.querySelector("[data-gallery-related-grid]");
  const metadataToggle = root.querySelector("[data-gallery-metadata-toggle]");
  const metadataCloseButton = root.querySelector("[data-gallery-metadata-close]");
  const metadataScrim = root.querySelector("[data-gallery-metadata-scrim]");
  const fullscreenToggle = root.querySelector("[data-gallery-fullscreen-toggle]");
  const closeButton = root.querySelector("[data-gallery-close]");
  const previousButton = root.querySelector("[data-gallery-prev]");
  const nextButton = root.querySelector("[data-gallery-next]");
  const frameElement = root.querySelector("[data-gallery-frame]");

  if (
    !(dialog instanceof HTMLDialogElement) ||
    !(lightboxShell instanceof HTMLElement) ||
    !(backdropElement instanceof HTMLElement) ||
    !(topbarElement instanceof HTMLElement) ||
    !(captionElement instanceof HTMLElement) ||
    !(imageElement instanceof HTMLImageElement) ||
    !(placeholderElement instanceof HTMLImageElement) ||
    !(counterElement instanceof HTMLElement) ||
    !(hashElement instanceof HTMLElement) ||
    !(titleElement instanceof HTMLElement) ||
    !(captionMetaElement instanceof HTMLElement) ||
    !(loadingElement instanceof HTMLElement) ||
    !(errorElement instanceof HTMLElement) ||
    !(retryButton instanceof HTMLButtonElement) ||
    !(errorNextButton instanceof HTMLButtonElement) ||
    !(metadataElement instanceof HTMLElement) ||
    !(metadataListElement instanceof HTMLElement) ||
    !(tagsSectionElement instanceof HTMLElement) ||
    !(tagListElement instanceof HTMLElement) ||
    !(relatedSectionElement instanceof HTMLElement) ||
    !(relatedTitleElement instanceof HTMLElement) ||
    !(relatedGridElement instanceof HTMLElement) ||
    !(metadataToggle instanceof HTMLButtonElement) ||
    !(metadataCloseButton instanceof HTMLButtonElement) ||
    !(metadataScrim instanceof HTMLElement) ||
    !(fullscreenToggle instanceof HTMLButtonElement) ||
    !(closeButton instanceof HTMLButtonElement) ||
    !(previousButton instanceof HTMLButtonElement) ||
    !(nextButton instanceof HTMLButtonElement) ||
    !(frameElement instanceof HTMLElement)
  ) {
    return null;
  }

  return {
    dialog,
    lightboxShell,
    backdropElement,
    topbarElement,
    captionElement,
    triggers,
    imageElement,
    placeholderElement,
    counterElement,
    hashElement,
    titleElement,
    captionMetaElement,
    loadingElement,
    errorElement,
    retryButton,
    errorNextButton,
    metadataElement,
    metadataListElement,
    tagsSectionElement,
    tagListElement,
    relatedSectionElement,
    relatedTitleElement,
    relatedGridElement,
    metadataToggle,
    metadataCloseButton,
    metadataScrim,
    fullscreenToggle,
    closeButton,
    previousButton,
    nextButton,
    frameElement,
  };
}

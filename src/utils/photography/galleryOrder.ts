import type {
  GalleryImage,
  PhotoMetadata,
  PortfolioCategory,
} from "../../data/photography";

export type OrderedGalleryEntry = {
  image: GalleryImage;
  category: PortfolioCategory;
  lightboxIndex: number;
};

export type OrderedGallerySection = {
  category: PortfolioCategory;
  entries: OrderedGalleryEntry[];
};

const hasIsoDate = (date: string): boolean => date.trim().length > 0;

/**
 * Sort gallery images newest first by ISO date string.
 * Undated frames (such as the three Changeable Hawk-Eagle frames) sort last;
 * ties break by editorial rating descending, then preserve manifest order.
 */
export function sortGalleryNewestFirst(items: readonly GalleryImage[]): GalleryImage[] {
  return items
    .map((item, manifestIndex) => ({ item, manifestIndex }))
    .sort((a, b) => {
      const aDated = hasIsoDate(a.item.date);
      const bDated = hasIsoDate(b.item.date);
      if (aDated !== bDated) {
        return aDated ? -1 : 1;
      }
      if (aDated && bDated && a.item.date !== b.item.date) {
        return b.item.date.localeCompare(a.item.date);
      }
      const ratingDiff = (b.item.rating ?? 0) - (a.item.rating ?? 0);
      if (ratingDiff !== 0) {
        return ratingDiff;
      }
      return a.manifestIndex - b.manifestIndex;
    })
    .map(({ item }) => item);
}

/**
 * Group and sort gallery frames by category so the gallery page and lazy
 * lightbox manifest share identical ordering and lightbox indexes.
 */
export function buildOrderedGallery(
  categories: readonly PortfolioCategory[],
  items: readonly GalleryImage[],
): {
  sections: OrderedGallerySection[];
  flat: OrderedGalleryEntry[];
} {
  let lightboxIndex = 0;
  const sections: OrderedGallerySection[] = [];
  const flat: OrderedGalleryEntry[] = [];

  for (const category of categories) {
    const sorted = sortGalleryNewestFirst(
      items.filter((img) => img.category === category.id),
    );
    const entries: OrderedGalleryEntry[] = sorted.map((image) => {
      const entry: OrderedGalleryEntry = {
        image,
        category,
        lightboxIndex,
      };
      lightboxIndex += 1;
      flat.push(entry);
      return entry;
    });
    sections.push({ category, entries });
  }

  return { sections, flat };
}

/**
 * Tile EXIF tokens matching the approved contact-sheet frames:
 * camera + exposure trio when present, else camera + lens (e.g. X-T200 frames).
 */
export function tileExifParts(meta?: PhotoMetadata): string[] {
  if (!meta) return [];
  const hasExposure = Boolean(
    meta.focalLength || meta.aperture || meta.shutterSpeed || meta.iso != null,
  );
  if (hasExposure) {
    return [
      meta.camera,
      meta.focalLength,
      meta.aperture,
      meta.shutterSpeed,
      meta.iso != null ? `ISO ${meta.iso}` : undefined,
    ].filter((part): part is string => Boolean(part));
  }
  return [meta.camera, meta.lens].filter((part): part is string => Boolean(part));
}

/**
 * Lightbox exposure parts (focal length, aperture, shutter, ISO) used in the
 * caption bar and metadata drawer.
 */
export function lightboxExposureParts(meta?: PhotoMetadata): string[] {
  if (!meta) return [];
  return [
    meta.focalLength,
    meta.aperture,
    meta.shutterSpeed,
    meta.iso != null ? `ISO ${meta.iso}` : undefined,
  ].filter((part): part is string => Boolean(part));
}

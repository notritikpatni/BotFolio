import { getImage } from "astro:assets";
import type { GalleryImage, PhotoMetadata } from "../../data/photography";
import { formatDisplayDate } from "../date";
import { lightboxExposureParts } from "./galleryOrder";
import type {
  GalleryDialogImage,
  GalleryLightboxMetadata,
} from "./photographyLightbox.types";

/* Build-time only: turns gallery frames into the JSON served by
   /photography/manifest.json on demand. */

export const exposureOf = (meta?: PhotoMetadata) =>
  lightboxExposureParts(meta).join(" ");

/* Deep-link id (#<slug>): the asset filename without its extension. */
export const frameSlug = (image: GalleryImage) =>
  image.filename.replace(/\.[^.]+$/, "");

const formatDateOrEmpty = (iso: string): string =>
  iso.trim() ? formatDisplayDate(iso) : "";

const lightboxMetadata = (
  image: GalleryImage,
  categoryLabel: string,
  dateDisplay: string,
  exposureParts: string[],
): GalleryLightboxMetadata => ({
  category: categoryLabel,
  date: image.date || undefined,
  dateDisplay: dateDisplay || undefined,
  camera: image.metadata?.camera,
  lens: image.metadata?.lens,
  exposure: exposureParts.length > 0 ? exposureParts.join(" ") : undefined,
});

export async function toLightboxItem(
  image: GalleryImage,
  categoryLabel: string,
  asset: ImageMetadata,
  index: number,
): Promise<GalleryDialogImage> {
  const [lightboxImage, relatedThumb] = await Promise.all([
    getImage({
      src: asset,
      widths: [960, 1440, 1920],
      sizes: "92vw",
      format: "webp",
      quality: 78,
    }),
    getImage({
      src: asset,
      width: 240,
      format: "webp",
      quality: 70,
    }),
  ]);

  const dateDisplay = formatDateOrEmpty(image.date);
  const exposureParts = lightboxExposureParts(image.metadata);

  return {
    index,
    slug: frameSlug(image),
    title: image.title,
    alt: image.alt,
    category: categoryLabel,
    date: image.date,
    dateDisplay,
    src: lightboxImage.src,
    srcSet: lightboxImage.srcSet.attribute,
    thumbSrc: relatedThumb.src,
    width: Number(lightboxImage.attributes.width),
    height: Number(lightboxImage.attributes.height),
    exposureParts,
    metadata: lightboxMetadata(image, categoryLabel, dateDisplay, exposureParts),
    tags: image.tags,
  } satisfies GalleryDialogImage;
}

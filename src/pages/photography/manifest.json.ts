import type { APIRoute } from "astro";
import { photographyGalleryData, photographyCategories } from "../../data/photography";
import { buildOrderedGallery } from "../../utils/photography/galleryOrder";
import { toLightboxItem } from "../../utils/photography/photographyLightbox.items";
import type { GalleryDialogImage } from "../../utils/photography/photographyLightbox.types";

type GalleryAssetModule = {
  default: ImageMetadata;
};

const galleryAssetModules = import.meta.glob<GalleryAssetModule>(
  "../../assets/photography/**/*.{avif,gif,jpeg,jpg,png,webp}",
  { eager: true },
);

const galleryAssets = new Map(
  Object.entries(galleryAssetModules).map(([path, module]) => [
    path.replace("../../assets/photography/", ""),
    module.default,
  ]),
);

export const GET: APIRoute = async () => {
  const { flat } = buildOrderedGallery(photographyCategories, photographyGalleryData);
  const items: GalleryDialogImage[] = [];
  const seenSlugs = new Set<string>();

  for (const entry of flat) {
    const assetPath = `${entry.category.id}/${entry.image.filename}`;
    const asset = galleryAssets.get(assetPath);
    if (!asset) {
      throw new Error(`Missing photography asset: ${assetPath}`);
    }
    const item = await toLightboxItem(
      entry.image,
      entry.category.label,
      asset,
      entry.lightboxIndex,
    );
    if (seenSlugs.has(item.slug)) {
      throw new Error(`Duplicate photography frame slug: ${item.slug}`);
    }
    seenSlugs.add(item.slug);
    items.push(item);
  }

  return new Response(JSON.stringify(items), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
    },
  });
};

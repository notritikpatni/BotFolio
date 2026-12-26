import type { APIContext } from "astro";
import { getCollection } from "astro:content";
import { slugOf } from "../utils/slug";
import { getFinishedBooks } from "../utils/library";
import { getTagPages } from "../utils/tagPages";

function toUrl(base: string, path: string) {
  return new URL(path, base).toString();
}

export async function GET(context: APIContext) {
  const site = (context.site ?? new URL("https://ritikpatni.me")).origin;

  /* Canonical form is slashless (matches <link rel="canonical"> and every
     internal link); build.format "file" serves these without a redirect. */
  const staticPaths = [
    "/",
    "/coding",
    "/about",
    "/blog",
    "/archive",
    "/search",
    "/newsletter",
    "/uses",
    "/now",
    "/ai",
    "/colophon",
    "/socials",
    "/library",
    "/resources",
    "/photography",
    "/resume",
    "/tags",
    /* /contact is a noindex redirect stub to /about#connect — not listed. */
  ];

  const blog = await getCollection("blog", ({ data }) => !data.draft);
  const newsletter = await getCollection(
    "newsletter",
    ({ data }) => !data.draft,
  );
  const books = getFinishedBooks();
  const highlights = await getCollection(
    "highlights",
    ({ data }) => !data.draft,
  );
  const resources = await getCollection(
    "resources",
    ({ data }) => !data.draft,
  );

  const tagPages = await getTagPages();

  const dynamicPaths = [
    ...blog.map((item) => `/blog/${slugOf(item)}`),
    ...tagPages.map(({ tag }) => `/tags/${tag}`),
    ...newsletter.map((item) => `/newsletter/${slugOf(item)}`),
    ...books.map((item) => `/library/books/${item.slug}`),
    ...highlights.map((item) => `/library/highlights/${slugOf(item)}`),
    ...resources.map((item) => `/resources/${slugOf(item)}`),
  ];

  const urls = [...staticPaths, ...dynamicPaths];

  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((path) => `  <url><loc>${toUrl(site, path)}</loc></url>`)
    .join("\n")}\n</urlset>`;

  return new Response(body, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
    },
  });
}

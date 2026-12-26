import type { APIContext } from "astro";
import { getCollection } from "astro:content";
import { dateTimestamp, toDate, type DateInput } from "../utils/date";
import { getFinishedBooks } from "../utils/library";
import { slugOf } from "../utils/slug";

const SITE = (context: APIContext) =>
  (context.site ?? new URL("https://ritikpatni.me")).toString().replace(/\/$/, "");

interface Entry {
  title: string;
  url: string;
  description: string;
  body: string;
  date?: DateInput;
}

export async function GET(context: APIContext) {
  const site = SITE(context);

  const blog = await getCollection("blog", ({ data }) => !data.draft);
  const newsletter = await getCollection("newsletter", ({ data }) => !data.draft);
  const books = getFinishedBooks();
  const highlights = await getCollection("highlights", ({ data }) => !data.draft);
  const resources = await getCollection("resources", ({ data }) => !data.draft);

  const entries: Entry[] = [
    ...blog.map((p) => ({
      title: p.data.title,
      url: `${site}/blog/${slugOf(p)}`,
      description: p.data.description,
      body: p.body ?? "",
      date: p.data.date,
    })),
    ...newsletter.map((p) => ({
      title: p.data.title,
      url: `${site}/newsletter/${slugOf(p)}`,
      description: p.data.description,
      body: p.body ?? "",
      date: p.data.date,
    })),
    ...books.map((p) => ({
      title: p.title,
      url: `${site}/library/books/${p.slug}`,
      description: p.description ?? `${p.title}${p.author ? ` by ${p.author}` : ""}`,
      body: (p.inlineNotes ?? []).join("\n\n"),
      date: `${p.finishedDateIso}T00:00:00.000Z`,
    })),
    ...highlights.map((p) => ({
      title: p.data.title,
      url: `${site}/library/highlights/${slugOf(p)}`,
      description: p.data.description,
      body: p.body ?? "",
      date: p.data.date,
    })),
    ...resources.map((p) => ({
      title: p.data.title,
      url: `${site}/resources/${slugOf(p)}`,
      description: p.data.description,
      body: p.body ?? "",
      date: p.data.date,
    })),
  ].sort((a, b) =>
    dateTimestamp(b.date ?? 0) - dateTimestamp(a.date ?? 0),
  );

  const sections = entries
    .map(
      (e) =>
        `## ${e.title}\nURL: ${e.url}${e.date ? `\nPublished: ${toDate(e.date).toISOString().slice(0, 10)}` : ""}\n${e.description ? e.description + "\n" : ""}\n${e.body.trim()}\n`,
    )
    .join("\n---\n\n");

  const header = `# Everything on ritikpatni.me

This file contains the full text of all published notes, blog posts, newsletters, book entries, and highlights from ritikpatni.me. For a curated overview, see /llms.txt.

`;

  const body = header + "\n---\n\n" + sections;

  return new Response(body, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

/* A weekly digest's row description: its links, by title ("Taking Back
   CSS-Tricks, ..."), in place of the generic frontmatter line. Site/author
   suffixes after " – ", " — ", or " | " are dropped. Shared by /, /blog, and /tags/reading. */
export const GENERIC_READING_DESCRIPTION = "What I'm reading this week.";

export const readingListItems = (body: string) =>
  [...body.matchAll(/^- \[([^\]]+)\]\(/gm)]
    .map(([, title]) => title.split(/ [–—|] /)[0].trim())
    .filter((title) => !/^share on /i.test(title));

export const readingListSummary = (body: string) =>
  readingListItems(body).join(", ");

export const blogRowDescription = (post: {
  body?: string;
  data: { tags: readonly string[]; description: string };
}) =>
  post.data.tags.includes("reading") &&
  post.data.description === GENERIC_READING_DESCRIPTION
    ? readingListSummary(post.body ?? "") || post.data.description
    : post.data.description;

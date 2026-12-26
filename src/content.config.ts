import { defineCollection } from "astro:content";
import { z } from "astro/zod";
import { glob } from "astro/loaders";
import { findResumeGuardViolations } from "./utils/resume-guard";
import { BLOG_TAGS } from "./config/tags";
import { updatedNotBeforeDate } from "./utils/date";

const baseSchema = z.object({
  title: z.string(),
  description: z.string().default(""),
  date: z.coerce.date(),
  draft: z.boolean().default(false),
  tags: z.array(z.string()).default([]),
  category: z.string().default(""),
  authors: z.array(z.string()).default(["Ritik Patni"]),
});

const highlightsSchema = baseSchema.extend({
  source_url: z.union([z.url(), z.literal("")]).default(""),
});

const blog = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/blog" }),
  /* updated: set by hand when a post is genuinely revised, as "YYYY-MM-DD".
     Compared by UTC calendar day, like every displayed date. */
  schema: baseSchema.extend({
    tags: z.array(z.enum(BLOG_TAGS)).min(1).max(2),
    updated: z.coerce.date().optional(),
    featured: z.boolean().optional(),
    source_url: z.string().default(""),
    source_type: z.string().default(""),
    source_title: z.string().default(""),
    source_author: z.string().default(""),
    reading_status: z.string().default(""),
    reading_start_date: z.string().default(""),
    reading_end_date: z.string().default(""),
    language: z.string().default(""),
    genres: z.array(z.string()).default([]),
    published_year: z.string().default(""),
    isbn13: z.string().default(""),
    isbn10: z.string().default(""),
    publisher: z.string().default(""),
    openlibrary_url: z.string().default(""),
  }).refine(updatedNotBeforeDate, {
    message: "updated must be on or after date (UTC calendar day).",
    path: ["updated"],
  }),
});

const newsletter = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/newsletter" }),
  schema: baseSchema,
});

const books = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/books" }),
  schema: baseSchema.extend({
    author: z.string().default(""),
    language: z.string().default(""),
    genres: z.array(z.string()).default([]),
    published_year: z.string().default(""),
    isbn13: z.string().default(""),
    isbn10: z.string().default(""),
    publisher: z.string().default(""),
    openlibrary_url: z.union([z.url(), z.literal("")]).default(""),
  }),
});

const highlights = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/highlights" }),
  schema: highlightsSchema,
});

const resources = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/resources" }),
  schema: baseSchema.extend({
    url: z.union([z.url(), z.literal("")]).default(""),
  }),
});

const resumeString = z
  .string()
  .min(1)
  .superRefine((value, ctx) => {
    for (const violation of findResumeGuardViolations(value)) {
      ctx.addIssue({
        code: "custom",
        message: `Resume content violates guard rule: ${violation}.`,
      });
    }
  });

const resumeHref = resumeString.refine(
  (value) => /^https?:\/\//i.test(value) || /^mailto:/i.test(value),
  { message: "Resume links must be absolute https:// or mailto: URLs." },
);

const resumeYear = z.number().int().min(1990).max(2100);

const resumeSchema = z.strictObject({
  name: resumeString,
  role: resumeString,
  location: resumeString,
  contact: z
    .array(
      z.strictObject({
        label: resumeString,
        href: resumeHref,
      }),
    )
    .min(1),
  skills: z
    .array(
      z.strictObject({
        category: resumeString,
        items: resumeString,
      }),
    )
    .min(1),
  experience: z
    .array(
      z.strictObject({
        company: resumeString,
        href: resumeHref.optional(),
        qualifier: resumeString.optional(),
        role: resumeString,
        start: resumeYear,
        end: z.union([resumeYear, z.literal("Present")]),
        location: resumeString,
        bullets: z.array(resumeString).min(1),
      }),
    )
    .min(1),
  earlier: z
    .array(
      z.strictObject({
        company: resumeString,
        role: resumeString,
        start: resumeYear,
        end: z.union([resumeYear, z.literal("Present")]),
        location: resumeString,
        description: resumeString,
      }),
    )
    .min(1),
  projects: z.array(resumeString).min(1),
});

const resume = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/resume" }),
  schema: resumeSchema,
});

export const collections = {
  blog,
  newsletter,
  books,
  highlights,
  resources,
  resume,
};

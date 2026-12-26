import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const RESUME_PDF_PUBLIC_PATH = "public/ritik-patni-resume.pdf";
export const RESUME_PDF_DIST_PATH = "dist/ritik-patni-resume.pdf";
export const RESUME_LOCK_PATH = "src/data/resume-pdf.lock.json";
export const RESUME_OG_DIST_PATH = "dist/og/resume.png";

export const RESUME_INPUT_FILES = [
  "src/content/resume/resume.md",
  "src/pages/resume/_resume.scss",
  "src/pages/resume/_resume.print.scss",
  "src/pages/resume/index.astro",
  "src/components/ResumeEntry.astro",
  "src/components/InlineLinks.astro",
  "src/layouts/BaseLayout/BaseLayout.astro",
  "src/layouts/BaseLayout/BaseLayout.scss",
  "src/styles/v2-tokens.scss",
  "src/styles/v2-typography.scss",
  "src/styles/field-notes.scss",
  "src/styles/global.scss",
];

export const FONTSOURCE_PACKAGES = [
  "@fontsource-variable/schibsted-grotesk",
  "@fontsource/eb-garamond",
  "@fontsource/ibm-plex-mono",
  "@fontsource/tiro-devanagari-hindi",
];

export async function sha256File(absPath) {
  return createHash("sha256").update(await readFile(absPath)).digest("hex");
}

export async function computeResumeInputsSha256(rootDir = process.cwd()) {
  const hash = createHash("sha256");

  for (const relPath of RESUME_INPUT_FILES) {
    const content = (await readFile(join(rootDir, relPath), "utf8")).replace(
      /\r\n/g,
      "\n",
    );
    hash.update(`file:${relPath}\n${Buffer.byteLength(content, "utf8")}\n${content}\n`);
  }

  const lockJson = JSON.parse(
    await readFile(join(rootDir, "package-lock.json"), "utf8"),
  );
  for (const pkgName of FONTSOURCE_PACKAGES) {
    const version =
      lockJson.packages?.[`node_modules/${pkgName}`]?.version ?? "unknown";
    hash.update(`font:${pkgName}@${version}\n`);
  }

  return hash.digest("hex");
}

import { execFile } from "node:child_process";
import { accessSync, constants as fsConstants, existsSync, readdirSync } from "node:fs";
import { copyFile, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { homedir, tmpdir } from "node:os";
import { extname, join, normalize, resolve } from "node:path";
import process from "node:process";
import { promisify } from "node:util";
import {
  RESUME_LOCK_PATH,
  RESUME_PDF_PUBLIC_PATH,
  computeResumeInputsSha256,
  sha256File,
} from "./lib/resume-inputs.mjs";

const execFileAsync = promisify(execFile);
const rootDir = process.cwd();
const distDir = join(rootDir, "dist");
const resumeHtmlPath = join(distDir, "resume.html");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

function isExecutable(filePath) {
  try {
    accessSync(filePath, fsConstants.X_OK);
    return true;
  } catch {
    return false;
  }
}

async function commandPath(name) {
  try {
    const { stdout } = await execFileAsync("which", [name]);
    const found = stdout.trim().split("\n")[0];
    return found && isExecutable(found) ? found : null;
  } catch {
    return null;
  }
}

async function findChrome() {
  if (process.env.RESUME_CHROME) {
    if (isExecutable(process.env.RESUME_CHROME)) return process.env.RESUME_CHROME;
    throw new Error(`RESUME_CHROME is not executable: ${process.env.RESUME_CHROME}`);
  }

  for (const bin of ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"]) {
    const found = await commandPath(bin);
    if (found) return found;
  }

  const cacheDir = join(homedir(), ".cache", "ms-playwright");
  if (existsSync(cacheDir)) {
    const dirs = readdirSync(cacheDir)
      .filter((name) => name.startsWith("chromium_headless_shell-"))
      .sort((a, b) => Number.parseInt(b.split("-").pop() ?? "0", 10) - Number.parseInt(a.split("-").pop() ?? "0", 10));

    for (const dir of dirs) {
      const base = join(cacheDir, dir);
      for (const candidate of [
        join(base, "chrome-headless-shell-linux64", "chrome-headless-shell"),
        join(base, "chrome-linux", "headless_shell"),
        join(base, "chrome-headless-shell-mac-arm64", "chrome-headless-shell"),
        join(base, "chrome-headless-shell-mac-x64", "chrome-headless-shell"),
      ]) {
        if (isExecutable(candidate)) return candidate;
      }
    }
  }

  throw new Error(
    "No Chromium binary found. Install google-chrome/chromium, Playwright headless shell, or set RESUME_CHROME.",
  );
}

function startStaticServer(root) {
  const server = createServer(async (req, res) => {
    try {
      let pathname = decodeURIComponent(new URL(req.url || "/", "http://127.0.0.1").pathname);
      if (pathname === "/resume" || pathname === "/resume/") pathname = "/resume.html";
      else if (pathname === "/") pathname = "/index.html";

      const safePath = normalize(pathname).replace(/^(\.\.[/\\])+/, "");
      const filePath = resolve(root, `.${safePath}`);
      if (!filePath.startsWith(resolve(root))) {
        res.writeHead(403).end("Forbidden");
        return;
      }

      const info = await stat(filePath).catch(() => null);
      if (!info || !info.isFile()) {
        res.writeHead(404).end("Not found");
        return;
      }

      res.writeHead(200, {
        "Content-Type": MIME_TYPES[extname(filePath).toLowerCase()] ?? "application/octet-stream",
      });
      res.end(await readFile(filePath));
    } catch {
      res.writeHead(500).end("Internal Server Error");
    }
  });

  return new Promise((res, rej) => {
    server.once("error", rej);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      if (!addr || typeof addr === "string") rej(new Error("Failed to bind local server"));
      else res({ server, port: addr.port });
    });
  });
}

async function assertPdfQuality(pdfPath) {
  const [{ stdout: infoOut }, { stdout: fontsOut }, { stdout: urlOut }] = await Promise.all([
    execFileAsync("pdfinfo", [pdfPath]),
    execFileAsync("pdffonts", [pdfPath]),
    execFileAsync("pdfinfo", ["-url", pdfPath]),
  ]);

  const failures = [];
  const title = infoOut.match(/^Title:\s*(.+)$/m)?.[1]?.trim() ?? "";
  if (title !== "Ritik Patni, Resume") {
    failures.push(`Expected PDF Title "Ritik Patni, Resume", got "${title}"`);
  }
  const pages = Number.parseInt(infoOut.match(/^Pages:\s+(\d+)/m)?.[1] ?? "0", 10);
  if (pages !== 1) failures.push(`Expected 1 PDF page, got ${pages}`);

  const sizeMatch = infoOut.match(/^Page size:\s+([\d.]+)\s*x\s*([\d.]+)\s*pts(.*)$/m);
  if (!sizeMatch) {
    failures.push("Unable to read PDF page size from pdfinfo");
  } else {
    const isA4 =
      Math.abs(Number.parseFloat(sizeMatch[1]) - 595.28) <= 2 &&
      Math.abs(Number.parseFloat(sizeMatch[2]) - 841.89) <= 2;
    if (!isA4 && !/\bA4\b/i.test(sizeMatch[3])) {
      failures.push(`Expected A4 page size, got ${sizeMatch[0]}`);
    }
  }

  const fontLines = fontsOut.split("\n").slice(2).map((l) => l.trim()).filter(Boolean);
  if (!fontLines.some((l) => /schibsted/i.test(l))) failures.push("Missing Schibsted Grotesk in pdffonts");
  if (!fontLines.some((l) => /garamond/i.test(l))) failures.push("Missing EB Garamond in pdffonts");
  for (const line of fontLines) {
    const cols = line.split(/\s+/);
    if (cols[cols.length - 3] !== "yes") failures.push(`Font missing ToUnicode map: ${line}`);
  }

  const urls = urlOut
    .split("\n")
    .map((line) => line.match(/((?:https?:\/\/|mailto:)\S+)/i)?.[1] ?? "")
    .filter(Boolean);
  if (urls.some((u) => /127\.0\.0\.1|localhost/i.test(u))) failures.push("PDF contains local 127.0.0.1 URL");
  if (!urls.some((u) => u.includes("ritikpatni.me/blog"))) failures.push("PDF missing /blog link");

  return { pages, linkCount: new Set(urls).size, failures };
}

async function main() {
  if (!existsSync(resumeHtmlPath)) {
    console.error("Missing dist/resume.html. Run: npm run build first.");
    process.exit(1);
  }
  for (const bin of ["pdfinfo", "pdffonts"]) {
    if (!(await commandPath(bin))) {
      throw new Error(`Missing poppler binary "${bin}". Install poppler-utils and retry.`);
    }
  }

  const chromeBin = await findChrome();
  const tempDir = await mkdtemp(join(tmpdir(), "botfolio-resume-pdf-"));
  const tempPdf = join(tempDir, "resume.pdf");
  const { server, port } = await startStaticServer(distDir);

  try {
    const args = [
      "--headless",
      "--disable-gpu",
      "--font-render-hinting=none",
      "--no-pdf-header-footer",
      `--user-data-dir=${join(tempDir, "profile")}`,
      "--virtual-time-budget=5000",
      "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
      ...(typeof process.getuid === "function" && process.getuid() === 0 ? ["--no-sandbox"] : []),
      `--print-to-pdf=${tempPdf}`,
      `http://127.0.0.1:${port}/resume`,
    ];
    await execFileAsync(chromeBin, args, { timeout: 60000 });
    if (!existsSync(tempPdf)) throw new Error("Chromium exited without creating PDF.");

    const { pages, linkCount, failures } = await assertPdfQuality(tempPdf);
    if (failures.length > 0) {
      console.error(JSON.stringify({ ok: false, failures }, null, 2));
      process.exit(1);
    }

    const committedPdfPath = join(rootDir, RESUME_PDF_PUBLIC_PATH);
    await copyFile(tempPdf, committedPdfPath);
    const lockPayload = {
      inputsSha256: await computeResumeInputsSha256(rootDir),
      pdfSha256: await sha256File(committedPdfPath),
      pages,
    };
    await writeFile(join(rootDir, RESUME_LOCK_PATH), `${JSON.stringify(lockPayload, null, 2)}\n`, "utf8");

    console.log(JSON.stringify({ ok: true, pdf: RESUME_PDF_PUBLIC_PATH, ...lockPayload, links: linkCount }, null, 2));
  } finally {
    await new Promise((r) => server.close(r));
    await rm(tempDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});

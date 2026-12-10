// Writes the site to dist/: each page in its layout, the 404 page, the
// sitemap, and public/ as is. Run with `pnpm build`; Node runs this
// TypeScript directly.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import type { Page } from "./html.ts";
import { renderDocument } from "./layout.ts";
import { notFound } from "./not-found.ts";
import { page as deletionEn } from "./pages/deletion-en.ts";
import { page as deletionEs } from "./pages/deletion-es.ts";
import { page as homeEn } from "./pages/home-en.ts";
import { page as homeEs } from "./pages/home-es.ts";
import { page as privacyEn } from "./pages/privacy-en.ts";
import { page as privacyEs } from "./pages/privacy-es.ts";
import { ROUTES } from "./site.ts";
import { sitemap } from "./sitemap.ts";

const site = join(import.meta.dirname, "..");
const dist = join(site, "dist");
const pages: Page[] = [homeEs, homeEn, privacyEs, privacyEn, deletionEs, deletionEn];

/** The file Workers static assets serves at `path` without a redirect: /privacidad is privacidad.html. */
function staticAssetFileForRoute(path: string) {
  return path === "/" ? "index.html" : `${path.slice(1)}.html`;
}

function write(file: string, text: string) {
  const target = join(dist, file);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, text);
}

const css = readFileSync(join(site, "src/styles/site.css"), "utf8");

rmSync(dist, { recursive: true, force: true });
cpSync(join(site, "public"), dist, { recursive: true });
for (const page of pages) {
  write(staticAssetFileForRoute(ROUTES[page.route][page.lang]), renderDocument(page, css));
}
write("404.html", notFound);
write("sitemap.xml", sitemap);

console.log(`Built ${pages.length + 1} pages and the sitemap in dist/.`);

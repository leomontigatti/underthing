import type { APIRoute } from "astro";
import { LAST_UPDATED, ROUTES, SITE_URL } from "../site";

// Hand-written so each page lists its translation (the slugs differ per
// language, which @astrojs/sitemap cannot pair).
export const GET: APIRoute = () => {
  const url = (path: string) => new URL(path, SITE_URL).href;
  const entries = Object.values(ROUTES).flatMap((paths) =>
    (["es", "en"] as const).map(
      (lang) => `  <url>
    <loc>${url(paths[lang])}</loc>
    <lastmod>${LAST_UPDATED.iso}</lastmod>
    <xhtml:link rel="alternate" hreflang="es-AR" href="${url(paths.es)}"/>
    <xhtml:link rel="alternate" hreflang="en" href="${url(paths.en)}"/>
    <xhtml:link rel="alternate" hreflang="x-default" href="${url(paths.es)}"/>
  </url>`,
    ),
  );
  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${entries.join("\n")}
</urlset>
`;
  return new Response(body, { headers: { "Content-Type": "application/xml" } });
};

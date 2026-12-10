import { contact } from "./contact.ts";
import { Html, html, type Page } from "./html.ts";
import { LEGAL, ROUTES, SITE_URL, type Lang } from "./site.ts";

const labels = {
  es: {
    skip: "Saltar al contenido",
    switchLabel: "English",
    privacy: "Política de privacidad",
    deletion: "Eliminación de datos",
    contact: "Contacto",
    policies: "Políticas",
  },
  en: {
    skip: "Skip to content",
    switchLabel: "Español",
    privacy: "Privacy policy",
    deletion: "Data deletion",
    contact: "Contact",
    policies: "Policies",
  },
};

const url = (path: string) => new URL(path, SITE_URL).href;

/** `page` as a whole document: head, header and footer around its body, with the site's CSS inlined. */
export function layout(page: Page, css: string): string {
  const { lang, route, title, description, body } = page;
  const other: Lang = lang === "es" ? "en" : "es";
  const paths = ROUTES[route];
  const t = labels[lang];
  const fullTitle = route === "home" ? title : `${title} · ${LEGAL.brand}`;

  return html`<!DOCTYPE html>
<html lang="${lang === "es" ? "es-AR" : "en"}">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${fullTitle}</title>
    <meta name="description" content="${description}">
    <link rel="canonical" href="${url(paths[lang])}">
    <link rel="alternate" hreflang="es-AR" href="${url(paths.es)}">
    <link rel="alternate" hreflang="en" href="${url(paths.en)}">
    <link rel="alternate" hreflang="x-default" href="${url(paths.es)}">
    <link rel="icon" href="/favicon.svg" type="image/svg+xml">
    <link rel="sitemap" href="/sitemap.xml">
    <meta name="color-scheme" content="light dark">
    <meta property="og:title" content="${fullTitle}">
    <meta property="og:description" content="${description}">
    <meta property="og:url" content="${url(paths[lang])}">
    <meta property="og:type" content="website">
    <meta property="og:locale" content="${lang === "es" ? "es_AR" : "en_US"}">
    <style>
${new Html(css)}    </style>
  </head>
  <body>
    <a class="skip" href="#main">${t.skip}</a>
    <header>
      <a class="brand" href="${ROUTES.home[lang]}">${LEGAL.brand}</a>
      <a href="${paths[other]}" hreflang="${other}" lang="${other}">${t.switchLabel}</a>
    </header>
    <main id="main">
${body}
    </main>
    <footer>
      <p>
        ${LEGAL.brand} — ${LEGAL.name} — CUIT ${LEGAL.cuit}
      </p>
      <p>
        ${t.contact}: ${contact(lang)}
      </p>
      <nav aria-label="${t.policies}">
        <a href="${ROUTES.privacy[lang]}">${t.privacy}</a>
        <a href="${ROUTES.deletion[lang]}">${t.deletion}</a>
      </nav>
    </footer>
  </body>
</html>
`.markup;
}

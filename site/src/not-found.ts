import { html } from "./html.ts";
import { ROUTES } from "./site.ts";

/** The 404 page, in both languages: Workers static assets serves it for any unknown path. */
export const notFound = html`<!DOCTYPE html>
<html lang="es-AR">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex">
    <title>404 · underthing</title>
    <link rel="icon" href="/favicon.svg" type="image/svg+xml">
    <style>
      body {
        font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
        max-width: 44rem;
        margin: 0 auto;
        padding: 3rem 1.25rem;
        line-height: 1.6;
      }
    </style>
  </head>
  <body>
    <main>
      <h1>404</h1>
      <p>Esta página no existe. <a href="${ROUTES.home.es}">Ir al inicio</a>.</p>
      <p lang="en">This page does not exist. <a href="${ROUTES.home.en}">Go to the home page</a>.</p>
    </main>
  </body>
</html>
`.markup;

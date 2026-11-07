// @ts-check
import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://underthing.dev",
  output: "static",
  trailingSlash: "never",
  // privacidad.html instead of privacidad/index.html, so Workers static
  // assets serves /privacidad without a redirect to /privacidad/.
  build: { format: "file" },
  // Compression drops the line break before an inline element on its own
  // line ("en la\n<a>" became "en la<a>"), gluing words to links.
  compressHTML: false,
});

import { defineConfig } from "cf/config";

// The Worker `underthing-site`: no Worker script, so every request is answered
// from the assets `pnpm run deploy` uploads (`cf deploy ./dist`) and
// `pnpm preview` serves. underthing.dev is the Worker's custom domain, so
// Cloudflare manages its DNS record and certificate. Other names in the zone,
// such as panel.underthing.dev, are not this Worker's: never add them here.
export default defineConfig({
  worker: {
    name: "underthing-site",
    compatibilityDate: "2026-11-01",
    assets: { htmlHandling: "auto-trailing-slash", notFoundHandling: "404-page" },
    domains: ["underthing.dev"],
    // A custom domain turns workers.dev off unless it is set; the site keeps it,
    // and its Preview URLs, as they are live.
    workersDev: true,
    previewUrls: true,
  },
});

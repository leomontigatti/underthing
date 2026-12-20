import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";

// The channel's build, which `cf deploy` and `cf dev` run: the Vite plugin
// bundles the Worker that `cloudflare.config.ts` declares.
export default defineConfig({
  plugins: [cloudflare()],
});

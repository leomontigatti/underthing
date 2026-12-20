import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";

// The channel's build and dev server, which `cf deploy` and `cf dev` run
// (README.md § The channel); the Worker itself is `cloudflare.config.ts`.
export default defineConfig({
  plugins: [cloudflare()],
});

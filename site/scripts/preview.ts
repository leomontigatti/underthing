import path from "node:path";
import process from "node:process";

import { Miniflare } from "miniflare";

import config from "../cloudflare.config.ts";

// `pnpm preview`: serves the built site in dist/ from the Workers runtime, as the
// deployed Worker does, with the asset handling cloudflare.config.ts declares.
// `cf dev` needs a build tool (Wrangler or the Vite plugin) the site does not use.

const { worker } = config;
const port = 8787;

const miniflare = new Miniflare({
  port,
  workers: [
    {
      config: {
        name: worker.name,
        compatibilityDate: worker.compatibilityDate,
        assets: {
          ...worker.assets,
          directory: path.join(import.meta.dirname, "../dist"),
          hasUserWorker: false,
        },
        // Never run: with no user Worker, every request is answered from the assets.
        manifest: {
          mainModule: "index.js",
          modulesRoot: import.meta.dirname,
          modules: { "index.js": { type: "esm", contents: "export default {};" } },
        },
      },
    },
  ],
});
const url = await miniflare.ready;
console.log(`underthing-site: ${url.href}`);

process.on("SIGINT", () => {
  void miniflare.dispose().then(() => process.exit());
});

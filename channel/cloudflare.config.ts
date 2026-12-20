import { bindings, defineConfig, exports } from "cf/config";

/**
 * The secrets the deployed channel cannot run without (README.md § The channel).
 * A declared secret is required, so a deploy that lacks one fails.
 * META_APP_SECRET signs Meta's webhook calls and deauthorize requests, and
 * exchanges a signup's code. WHATSAPP_VERIFY_TOKEN is the token set with the
 * callback in Meta's dashboard, for the webhook's GET handshake.
 * CHANNEL_ENCRYPTION_KEY is 32 random bytes in base64, from which each
 * connection's key is derived to seal its token and PIN.
 */
const required = {
  META_APP_SECRET: bindings.secret(),
  WHATSAPP_VERIFY_TOKEN: bindings.secret(),
  CHANNEL_ENCRYPTION_KEY: bindings.secret(),
};

/**
 * Configuration, not secret (the signup page hands both to the browser), set as
 * Worker secrets: the Meta app's id and the Facebook Login for Business
 * configuration that runs Embedded Signup. Without them `signupLaunch()` returns
 * null, so a deploy does not require them; a secret set on the Worker stays
 * across deploys. Declared locally, since there a name reaches the Worker only
 * when declared.
 */
const signup = {
  META_APP_ID: bindings.secret(),
  WHATSAPP_SIGNUP_CONFIG_ID: bindings.secret(),
};

// underthing's WhatsApp channel (mirana's ADR-0018 and ADR-0019): its build and
// deploy (`pnpm exec cf deploy`, in the `production` mode) and its tests (the
// `test` mode) read this file. Every deploy, domain and secret needs the
// owner's go-ahead.
export default defineConfig(({ mode }) => {
  // The tests declare no secret: `vitest.config.ts` binds made-up ones.
  const secrets =
    mode === "test" ? {} : { ...required, ...(mode === "development" ? signup : null) };
  return {
    worker: {
      // mirana's `CHANNEL` binding names this Worker and its `WhatsappChannel`
      // entrypoint: neither may change.
      name: "underthing-channel",
      entrypoint: "./src/index.ts",
      compatibilityDate: "2026-12-01",
      observability: { enabled: true },
      // Meta's webhook callback (/whatsapp/webhook) and deauthorize callback
      // (/meta/deauthorize). Attaching the custom domain creates its DNS record:
      // read ~/.t3/projects/infra/README.md and AGENTS.md first.
      domains: ["channel.underthing.dev"],
      workersDev: false,
      previewUrls: false,
      // Every Durable Object class the Worker has, with the storage it has: what
      // keeps the objects when a deploy switches from Wrangler's tagged
      // migrations to `exports`. A class created, deleted or renamed here is a
      // one-way door no rollback undoes.
      exports: {
        // The one object that maps each connected number and account to its product and customer.
        WhatsappDirectory: exports.durableObject({ storage: "sqlite" }),
        // One object per customer's connection: its sealed token and PIN, mode and state.
        WhatsappConnection: exports.durableObject({ storage: "sqlite" }),
      },
      env: {
        DIRECTORY: bindings.durableObject({
          worker: "underthing-channel",
          exportName: "WhatsappDirectory",
        }),
        CONNECTIONS: bindings.durableObject({
          worker: "underthing-channel",
          exportName: "WhatsappConnection",
        }),
        // Each product's Worker, which the channel delivers events to: the binding
        // is `PRODUCT_` and the product's name (its `props.product`) in uppercase.
        // A new product is a new binding here and a redeploy.
        PRODUCT_MIRANA: bindings.worker({ worker: "mirana", exportName: "ChannelProduct" }),
        ...secrets,
      },
    },
  };
});

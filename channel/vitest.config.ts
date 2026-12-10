import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

// The tests run in workerd against `test/worker.ts`: the channel's Worker, plus
// a fake product it delivers to (`PRODUCT_FAKE`) through a service binding to
// itself. Meta is faked at `fetch` in each test.
export default defineConfig({
  plugins: [
    cloudflareTest({
      main: "./test/worker.ts",
      wrangler: { configPath: "./wrangler.jsonc" },
      miniflare: {
        bindings: {
          META_APP_ID: "1234567890",
          META_APP_SECRET: "the-app-secret",
          WHATSAPP_VERIFY_TOKEN: "the-verify-token",
          WHATSAPP_SIGNUP_CONFIG_ID: "987654321",
          // A made-up key, 32 bytes in base64.
          CHANNEL_ENCRYPTION_KEY: btoa("k".repeat(32)),
        },
        serviceBindings: {
          PRODUCT_FAKE: { name: "underthing-channel", entrypoint: "FakeProduct" },
          // The channel as products reach it: the fake product's binding, and two it must refuse.
          CHANNEL_AS_FAKE: {
            name: "underthing-channel",
            entrypoint: "WhatsappChannel",
            props: { product: "fake", contractVersion: 1 },
          },
          CHANNEL_AS_STRANGER: {
            name: "underthing-channel",
            entrypoint: "WhatsappChannel",
            props: { product: "stranger", contractVersion: 1 },
          },
          CHANNEL_AS_FAKE_V2: {
            name: "underthing-channel",
            entrypoint: "WhatsappChannel",
            props: { product: "fake", contractVersion: 2 },
          },
        },
      },
    }),
  ],
  test: { include: ["test/**/*.test.ts"] },
});

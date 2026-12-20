import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

import { secretValues } from "./test/secrets.ts";

// The tests run in workerd against `test/worker.ts`: the channel's Worker, plus
// a fake product it delivers to (`PRODUCT_FAKE`) through a service binding to
// itself. Meta is faked at `fetch` in each test.
export default defineConfig({
  plugins: [
    cloudflareTest({
      main: "./test/worker.ts",
      // The Worker as cloudflare.config.ts declares it, in its `test` mode, which
      // declares no secret: the made-up ones are bound here.
      config: true,
      miniflare: {
        bindings: {
          ...secretValues,
          META_APP_ID: "1234567890",
          WHATSAPP_SIGNUP_CONFIG_ID: "987654321",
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
  // One file at a time: every file shares the one directory object, and files run side by side
  // left a directory call hanging now and then.
  test: {
    include: ["test/**/*.test.ts"],
    fileParallelism: false,
  },
});

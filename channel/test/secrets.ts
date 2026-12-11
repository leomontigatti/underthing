// The channel's Worker secrets in the tests, made up. `vitest.config.ts` binds
// them, beside the signup's settings.
export const secretValues = {
  META_APP_SECRET: "the-app-secret",
  WHATSAPP_VERIFY_TOKEN: "the-verify-token",
  CHANNEL_ENCRYPTION_KEY: btoa("k".repeat(32)),
};

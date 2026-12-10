import { env, exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";

import { fakeProduct } from "./fake-product.ts";
import {
  connectInDirectory,
  metaSignature,
  numberChange,
  postWebhook,
  textMessage,
  webhookOf,
} from "./meta.ts";
import { deleteSecret, restoreSecrets, secretValues, setSecret } from "./secrets.ts";

// The channel's Secrets Store secrets when the account's store lacks one, or
// holds it empty: each call that needs it fails, a 500 Meta repeats, rather
// than comparing against nothing.

afterEach(async () => {
  await restoreSecrets();
  fakeProduct.reset();
  vi.restoreAllMocks();
});

/** The status a call answers, or 500 for one whose handler threw. */
async function statusOf(call: Promise<Response>) {
  try {
    return (await call).status;
  } catch {
    return 500;
  }
}

const handshake = (token: string) =>
  exports.default.fetch(
    `https://channel.test/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=${token}&hub.challenge=42`,
  );

const deauthorize = () =>
  exports.default.fetch(
    new Request("https://channel.test/meta/deauthorize", {
      method: "POST",
      body: new URLSearchParams({ signed_request: "a.b" }),
    }),
  );

describe("a secret the store lacks", () => {
  it("fails the webhook's handshake without the verify token", async () => {
    await deleteSecret("WHATSAPP_VERIFY_TOKEN");

    expect(await statusOf(handshake(""))).toBe(500);
  });

  it("fails a webhook call and a deauthorize request without the app secret, delivering nothing", async () => {
    const connection = await connectInDirectory();
    const payload = webhookOf(
      numberChange(connection, "messages", { messages: [textMessage("wamid.A", "hola")] }),
    );
    // Signed while the secret is there, so only its absence fails the call.
    const body = JSON.stringify(payload);
    const signature = await metaSignature(body);
    await deleteSecret("META_APP_SECRET");

    expect(await statusOf(postWebhook(body, signature))).toBe(500);
    expect(await statusOf(deauthorize())).toBe(500);
    expect(fakeProduct.deliveries).toEqual([]);
  });

  it("launches no signup without the app secret or the encryption key", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await deleteSecret("META_APP_SECRET");
    const withoutAppSecret = await env.CHANNEL_AS_FAKE.signupLaunch();
    await setSecret("META_APP_SECRET", secretValues.META_APP_SECRET);
    await deleteSecret("CHANNEL_ENCRYPTION_KEY");
    const withoutKey = await env.CHANNEL_AS_FAKE.signupLaunch();

    expect([withoutAppSecret, withoutKey]).toEqual([null, null]);
  });
});

describe("an empty secret", () => {
  it("fails the handshake rather than take an empty token", async () => {
    await setSecret("WHATSAPP_VERIFY_TOKEN", "");

    expect(await statusOf(handshake(""))).toBe(500);
  });
});

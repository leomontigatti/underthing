import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";

import { fakeProduct } from "./fake-product.ts";
import { handleDeauthorize } from "../src/deauthorize.ts";
import { handleWebhook } from "../src/webhook.ts";
import { connectInDirectory, metaSignature, numberChange, textMessage, webhookOf } from "./meta.ts";
import { deleteSecret, restoreSecrets, secretValues, setSecret } from "./secrets.ts";

// The channel's Secrets Store secrets when the account's store lacks one, or
// holds it empty: each call that needs it fails, a 500 Meta repeats, rather
// than comparing against nothing.

afterEach(async () => {
  await restoreSecrets();
  fakeProduct.reset();
  vi.restoreAllMocks();
});

// The handlers are called directly, so a test sees the error they throw (which the runtime
// answers with a 500), and an unrelated failure does not pass for the secret's.
const handshake = (token: string) =>
  handleWebhook(
    new Request(
      `https://channel.test/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=${token}&hub.challenge=42`,
    ),
    env,
  );

const deauthorize = () =>
  handleDeauthorize(
    new Request("https://channel.test/meta/deauthorize", {
      method: "POST",
      body: new URLSearchParams({ signed_request: "a.b" }),
    }),
    env,
  );

const webhookCall = (body: string, signature: string) =>
  handleWebhook(
    new Request("https://channel.test/whatsapp/webhook", {
      method: "POST",
      headers: { "x-hub-signature-256": signature },
      body,
    }),
    env,
  );

const notFound = (name: string) => new RegExp(`Secret "${name}" not found`);

describe("a secret the store lacks", () => {
  it("fails the webhook's handshake without the verify token", async () => {
    await deleteSecret("WHATSAPP_VERIFY_TOKEN");

    await expect(handshake("")).rejects.toThrow(
      notFound("underthing-channel-whatsapp-verify-token"),
    );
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

    await expect(webhookCall(body, signature)).rejects.toThrow(
      notFound("underthing-channel-meta-app-secret"),
    );
    await expect(deauthorize()).rejects.toThrow(notFound("underthing-channel-meta-app-secret"));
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

    await expect(handshake("")).rejects.toThrow("The secret WHATSAPP_VERIFY_TOKEN is empty");
  });

  it("launches no signup with an empty app secret or encryption key", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await setSecret("META_APP_SECRET", "");
    const withEmptyAppSecret = await env.CHANNEL_AS_FAKE.signupLaunch();
    await setSecret("META_APP_SECRET", secretValues.META_APP_SECRET);
    await setSecret("CHANNEL_ENCRYPTION_KEY", "");
    const withEmptyKey = await env.CHANNEL_AS_FAKE.signupLaunch();

    expect([withEmptyAppSecret, withEmptyKey]).toEqual([null, null]);
  });
});

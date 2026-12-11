import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";

import { fakeProduct } from "./fake-product.ts";
import { handleDeauthorize } from "../src/deauthorize.ts";
import { handleWebhook } from "../src/webhook.ts";
import { connectInDirectory, metaSignature, numberChange, textMessage, webhookOf } from "./meta.ts";

// The channel's Worker secrets when one is not set, or is empty: each call
// that needs it fails, a 500 Meta repeats, rather than comparing against
// nothing.

type SecretName = "META_APP_SECRET" | "WHATSAPP_VERIFY_TOKEN" | "CHANNEL_ENCRYPTION_KEY";

/** The Worker's env with `name` unset (`undefined`) or set to `value`. */
const envWith = (name: SecretName, value: string | undefined): Cloudflare.Env => ({
  ...env,
  [name]: value,
});

/**
 * Runs `run` while the channel's own env has `name` as `value`: the bound
 * entrypoints read the same env object as the tests.
 */
async function whileSecret<T>(
  name: SecretName,
  value: string | undefined,
  run: () => Promise<T>,
): Promise<T> {
  const before = env[name];
  env[name] = value;
  try {
    return await run();
  } finally {
    env[name] = before;
  }
}

afterEach(() => {
  fakeProduct.reset();
  vi.restoreAllMocks();
});

// The handlers are called directly, so a test sees the error they throw (which the runtime
// answers with a 500), and an unrelated failure does not pass for the secret's.
const handshake = (token: string, withEnv: Cloudflare.Env) =>
  handleWebhook(
    new Request(
      `https://channel.test/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=${token}&hub.challenge=42`,
    ),
    withEnv,
  );

const deauthorize = (withEnv: Cloudflare.Env) =>
  handleDeauthorize(
    new Request("https://channel.test/meta/deauthorize", {
      method: "POST",
      body: new URLSearchParams({ signed_request: "a.b" }),
    }),
    withEnv,
  );

const webhookCall = (body: string, signature: string, withEnv: Cloudflare.Env) =>
  handleWebhook(
    new Request("https://channel.test/whatsapp/webhook", {
      method: "POST",
      headers: { "x-hub-signature-256": signature },
      body,
    }),
    withEnv,
  );

describe("a secret not set", () => {
  it("fails the webhook's handshake without the verify token", async () => {
    await expect(handshake("", envWith("WHATSAPP_VERIFY_TOKEN", undefined))).rejects.toThrow(
      "The secret WHATSAPP_VERIFY_TOKEN is not set",
    );
  });

  it("fails a webhook call and a deauthorize request without the app secret, delivering nothing", async () => {
    const connection = await connectInDirectory();
    const payload = webhookOf(
      numberChange(connection, "messages", { messages: [textMessage("wamid.A", "hola")] }),
    );
    // Signed with the secret, so only its absence fails the call.
    const body = JSON.stringify(payload);
    const signature = await metaSignature(body);
    const withoutSecret = envWith("META_APP_SECRET", undefined);

    await expect(webhookCall(body, signature, withoutSecret)).rejects.toThrow(
      "The secret META_APP_SECRET is not set",
    );
    await expect(deauthorize(withoutSecret)).rejects.toThrow(
      "The secret META_APP_SECRET is not set",
    );
    expect(fakeProduct.deliveries).toEqual([]);
  });

  it("launches no signup without the app secret or the encryption key", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const withoutAppSecret = await whileSecret("META_APP_SECRET", undefined, () =>
      env.CHANNEL_AS_FAKE.signupLaunch(),
    );
    const withoutKey = await whileSecret("CHANNEL_ENCRYPTION_KEY", undefined, () =>
      env.CHANNEL_AS_FAKE.signupLaunch(),
    );

    expect([withoutAppSecret, withoutKey]).toEqual([null, null]);
    expect(await env.CHANNEL_AS_FAKE.signupLaunch()).not.toBeNull();
  });
});

describe("an empty secret", () => {
  it("fails the handshake rather than take an empty token", async () => {
    await expect(handshake("", envWith("WHATSAPP_VERIFY_TOKEN", ""))).rejects.toThrow(
      "The secret WHATSAPP_VERIFY_TOKEN is empty",
    );
  });

  it("launches no signup with an empty app secret or encryption key", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const withEmptyAppSecret = await whileSecret("META_APP_SECRET", "", () =>
      env.CHANNEL_AS_FAKE.signupLaunch(),
    );
    const withEmptyKey = await whileSecret("CHANNEL_ENCRYPTION_KEY", "", () =>
      env.CHANNEL_AS_FAKE.signupLaunch(),
    );

    expect([withEmptyAppSecret, withEmptyKey]).toEqual([null, null]);
  });
});

import { env, exports } from "cloudflare:workers";
import { runDurableObjectAlarm } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { WhatsappChannel as WhatsappChannelEntrypoint } from "../src/channel.ts";
import { connectionOf } from "../src/connection.ts";
import { fakeMeta, json, signupRoutes } from "./fake-meta.ts";
import { fakeProduct } from "./fake-product.ts";
import { appSecret, freshId } from "./meta.ts";

const channel = (env as unknown as Record<string, Service<WhatsappChannelEntrypoint>>)
  .CHANNEL_AS_FAKE as Service<WhatsappChannelEntrypoint>;

let meta: ReturnType<typeof fakeMeta> | null = null;

beforeEach(() => {
  fakeProduct.reset();
});

afterEach(() => {
  meta?.restore();
  meta = null;
});

function base64Url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

/** A `signed_request` as Meta signs it: HMAC-SHA256 of the payload's base64url text. */
async function signedRequest(payload: unknown, secret = appSecret) {
  const encodedPayload = base64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(encodedPayload));
  return `${base64Url(new Uint8Array(signature))}.${encodedPayload}`;
}

function deauthorize(signed: string) {
  return exports.default.fetch(
    new Request("https://channel.test/meta/deauthorize", {
      method: "POST",
      body: new URLSearchParams({ signed_request: signed }),
    }),
  );
}

/** A fresh customer signed up by the Meta user `metaUserId`. */
async function connectedBy(metaUserId: string) {
  const customerId = `customer-${freshId()}`;
  const [phoneNumberId, accountId] = [freshId(), freshId()];
  meta = fakeMeta({
    ...signupRoutes(accountId, phoneNumberId),
    "GET /debug_token": () => json({ data: { user_id: metaUserId } }),
  });
  await channel.finishSignup(customerId, {
    mode: "cloudApi",
    code: "the-code",
    businessAccountId: accountId,
    phoneNumberId,
  });
  meta.restore();
  return customerId;
}

describe("Meta's deauthorize callback", () => {
  it("fails the connections the user made and tells their product", async () => {
    const userId = freshId();
    const customerId = await connectedBy(userId);
    const bystander = await connectedBy(freshId());

    const response = await deauthorize(
      await signedRequest({ algorithm: "HMAC-SHA256", issued_at: 1765000000, user_id: userId }),
    );
    await runDurableObjectAlarm(connectionOf(env, { product: "fake", customerId }));
    await vi.waitFor(() => expect(fakeProduct.deliveries).toHaveLength(1));

    expect(response.status).toBe(200);
    expect((await channel.connection(customerId))?.state).toBe("failed");
    expect((await channel.connection(bystander))?.state).toBe("connected");
    expect(fakeProduct.deliveries).toEqual([
      {
        contractVersion: 1,
        customerId,
        events: [{ kind: "partnerRemoved", reason: null, initiatedBy: "USER" }],
      },
    ]);
  });

  it("refuses a request signed with another secret, or not signed at all", async () => {
    const userId = freshId();
    const customerId = await connectedBy(userId);
    const payload = { algorithm: "HMAC-SHA256", user_id: userId };

    const responses = await Promise.all([
      deauthorize(await signedRequest(payload, "another-secret")),
      deauthorize(`x.${base64Url(new TextEncoder().encode(JSON.stringify(payload)))}`),
      deauthorize("not-a-signed-request"),
    ]);

    expect(responses.map((response) => response.status)).toEqual([401, 401, 401]);
    expect((await channel.connection(customerId))?.state).toBe("connected");
  });

  it("answers 200 for a user who made no connection", async () => {
    const response = await deauthorize(
      await signedRequest({ algorithm: "HMAC-SHA256", user_id: freshId() }),
    );

    expect(response.status).toBe(200);
  });
});

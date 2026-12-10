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

/** A time Meta signs at after the tests' connections were made: the next whole second. */
const nowSeconds = () => Math.floor(Date.now() / 1000) + 1;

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
      await signedRequest({ algorithm: "HMAC-SHA256", issued_at: nowSeconds(), user_id: userId }),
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

describe("the deauthorize callback's edges", () => {
  it("leaves a connection made after Meta signed the request", async () => {
    const userId = freshId();
    const customerId = await connectedBy(userId);

    const response = await deauthorize(
      await signedRequest({
        algorithm: "HMAC-SHA256",
        issued_at: nowSeconds() - 3600,
        user_id: userId,
      }),
    );

    expect(response.status).toBe(200);
    expect((await channel.connection(customerId))?.state).toBe("connected");
  });

  it("refuses a wrong algorithm, a malformed payload and three parts", async () => {
    const userId = freshId();
    const customerId = await connectedBy(userId);
    const good = await signedRequest({ algorithm: "HMAC-SHA256", user_id: userId });

    const responses = await Promise.all([
      deauthorize(await signedRequest({ algorithm: "HMAC-SHA1", user_id: userId })),
      deauthorize(await signedRequest("not an object")),
      deauthorize(`${good}.extra`),
      deauthorize(`${good.split(".")[0]}.%%%`),
    ]);

    expect(responses.map((response) => response.status)).toEqual([401, 401, 401, 401]);
    expect((await channel.connection(customerId))?.state).toBe("connected");
  });

  it("accepts a padded signature, and answers 200 without acting for a request naming no user", async () => {
    const userId = freshId();
    const customerId = await connectedBy(userId);
    const [signature, payload] = (
      await signedRequest({ algorithm: "HMAC-SHA256", issued_at: nowSeconds(), user_id: userId })
    ).split(".");
    const padded = `${signature}${"=".repeat((4 - ((signature?.length ?? 0) % 4)) % 4)}.${payload}`;

    const noUser = await deauthorize(
      await signedRequest({ algorithm: "HMAC-SHA256", user_id: 42 }),
    );
    const removed = await deauthorize(padded);

    expect([noUser.status, removed.status]).toEqual([200, 200]);
    expect((await channel.connection(customerId))?.state).toBe("failed");
  });

  it("answers 405 to a GET", async () => {
    const response = await exports.default.fetch("https://channel.test/meta/deauthorize");

    expect(response.status).toBe(405);
  });
});

describe("the deauthorize callback's time", () => {
  it("keeps a connection when Meta says not when it signed, says it in fractions, or signed in the second it was made", async () => {
    const userId = freshId();
    const customerId = await connectedBy(userId);
    const connectedAt = (await channel.connection(customerId))?.connectedAt ?? 0;
    const sameSecond = Math.floor(connectedAt / 1000);

    const responses = [
      await deauthorize(await signedRequest({ algorithm: "HMAC-SHA256", user_id: userId })),
      await deauthorize(
        await signedRequest({ algorithm: "HMAC-SHA256", issued_at: "soon", user_id: userId }),
      ),
      await deauthorize(
        await signedRequest({
          algorithm: "HMAC-SHA256",
          issued_at: sameSecond + 60.5,
          user_id: userId,
        }),
      ),
      await deauthorize(
        await signedRequest({ algorithm: "HMAC-SHA256", issued_at: sameSecond, user_id: userId }),
      ),
    ];

    expect(responses.map((response) => response.status)).toEqual([200, 200, 200, 200]);
    expect((await channel.connection(customerId))?.state).toBe("connected");
  });
});

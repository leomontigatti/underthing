import { env, exports } from "cloudflare:workers";
import { runDurableObjectAlarm } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { connectionOf } from "../src/connection.ts";
import { fakeMeta, signupRoutes } from "./fake-meta.ts";
import { fakeProduct } from "./fake-product.ts";
import { appSecret, freshId } from "./meta.ts";

const channel = env.CHANNEL_AS_FAKE;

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
const nextWholeSecond = () => Math.floor(Date.now() / 1000) + 1;

function deauthorize(signed: string) {
  return exports.default.fetch(
    new Request("https://channel.test/meta/deauthorize", {
      method: "POST",
      body: new URLSearchParams({ signed_request: signed }),
    }),
  );
}

async function connected() {
  const customerId = `customer-${freshId()}`;
  const [phoneNumberId, accountId] = [freshId(), freshId()];
  meta = fakeMeta(signupRoutes(accountId, phoneNumberId));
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
  it("leaves the connection of the person who removed the app, whose token still works, and tells no product", async () => {
    const userId = freshId();
    const customerId = await connected();

    const response = await deauthorize(
      await signedRequest({
        algorithm: "HMAC-SHA256",
        issued_at: nextWholeSecond(),
        user_id: userId,
      }),
    );
    await runDurableObjectAlarm(connectionOf(env, { product: "fake", customerId }));

    expect(response.status).toBe(200);
    expect((await channel.connection(customerId))?.state).toBe("connected");
    expect(fakeProduct.deliveries).toEqual([]);
  });

  it("refuses a request signed with another secret, or not signed at all", async () => {
    const userId = freshId();
    const customerId = await connected();
    const payload = { algorithm: "HMAC-SHA256", user_id: userId };

    const otherSecret = await signedRequest(payload, "another-secret");
    const responses = await Promise.all([
      deauthorize(otherSecret),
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
  it("refuses a wrong algorithm, a malformed payload and three parts", async () => {
    const userId = freshId();
    const customerId = await connected();
    const good = await signedRequest({ algorithm: "HMAC-SHA256", user_id: userId });

    const [sha1, notAnObject] = await Promise.all([
      signedRequest({ algorithm: "HMAC-SHA1", user_id: userId }),
      signedRequest("not an object"),
    ]);
    const responses = await Promise.all([
      deauthorize(sha1),
      deauthorize(notAnObject),
      deauthorize(`${good}.extra`),
      deauthorize(`${good.split(".")[0]}.%%%`),
    ]);

    expect(responses.map((response) => response.status)).toEqual([401, 401, 401, 401]);
    expect((await channel.connection(customerId))?.state).toBe("connected");
  });

  it("accepts a padded signature, and answers 200 for a request naming no user", async () => {
    const userId = freshId();
    const customerId = await connected();
    const [signature, payload] = (
      await signedRequest({
        algorithm: "HMAC-SHA256",
        issued_at: nextWholeSecond(),
        user_id: userId,
      })
    ).split(".");
    const padded = `${signature}${"=".repeat((4 - ((signature?.length ?? 0) % 4)) % 4)}.${payload}`;

    const noUser = await deauthorize(
      await signedRequest({ algorithm: "HMAC-SHA256", user_id: 42 }),
    );
    const removed = await deauthorize(padded);

    expect([noUser.status, removed.status]).toEqual([200, 200]);
    expect((await channel.connection(customerId))?.state).toBe("connected");
  });

  it("answers 405 to a GET", async () => {
    const response = await exports.default.fetch("https://channel.test/meta/deauthorize");

    expect(response.status).toBe(405);
  });
});

import { env, exports } from "cloudflare:workers";

import { directoryOf } from "../src/directory.ts";
import { secretValues } from "./secrets.ts";

// What the tests send as Meta, and the connections they set up in the directory.

export const appSecret = secretValues.META_APP_SECRET;

const encoder = new TextEncoder();

async function hmacHex(secret: string, data: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(data));
  return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** The header Meta sends: `sha256=` and the hex HMAC of the raw body with the app secret. */
export async function metaSignature(body: string, secret = appSecret) {
  return `sha256=${await hmacHex(secret, body)}`;
}

/** Posts `payload` to the webhook as Meta does, signed unless `signature` says otherwise. */
export async function postWebhook(payload: unknown, signature?: string | null) {
  const body = typeof payload === "string" ? payload : JSON.stringify(payload);
  const header = signature === undefined ? await metaSignature(body) : signature;
  return exports.default.fetch(
    new Request("https://channel.test/whatsapp/webhook", {
      method: "POST",
      headers: header === null ? {} : { "x-hub-signature-256": header },
      body,
    }),
  );
}

let next = 100_000_000;
/** Fresh digits, so each test's ids are its own. */
export function freshId() {
  next += 1;
  return String(next) + String(Math.floor(Math.random() * 1e6)).padStart(6, "0");
}

export interface TestConnection {
  product: string;
  customerId: string;
  phoneNumberId: string;
  businessAccountId: string;
}

/** A number and account of their own, mapped to a fresh customer of `product` in the directory. */
export async function connectInDirectory(product = "fake"): Promise<TestConnection> {
  const connection = {
    product,
    customerId: `customer-${freshId()}`,
    phoneNumberId: freshId(),
    businessAccountId: freshId(),
  };
  const claimed = await directoryOf(env).claim({ ...connection, metaUserId: null });
  if (!claimed.ok) {
    throw new Error(`claim refused: ${claimed.reason}`);
  }
  return connection;
}

/** A webhook call with one entry per change, each for its account. */
export function webhookOf(...changes: { account: string; field: string; value: unknown }[]) {
  return {
    object: "whatsapp_business_account",
    entry: changes.map(({ account, field, value }) => ({
      id: account,
      changes: [{ field, value }],
    })),
  };
}

/** A change about `connection`'s number, in `field`, with `value`'s lists. */
export function numberChange<Lists extends object>(
  connection: TestConnection,
  field: string,
  value: Lists,
) {
  return {
    account: connection.businessAccountId,
    field,
    value: {
      messaging_product: "whatsapp",
      metadata: { display_phone_number: "15550783881", phone_number_id: connection.phoneNumberId },
      ...value,
    },
  };
}

/** A user's text message, as Meta sends it. */
export function textMessage(id: string, body: string, from = "5493514440000") {
  return { from, id, timestamp: "1765000000", type: "text", text: { body } };
}

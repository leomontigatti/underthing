import { z } from "zod";

// Reading the Worker's secrets, and comparing and checking what Meta signs
// with the app secret.

const encoder = new TextEncoder();

/**
 * A secret's value from the Secrets Store. Throws when the store lacks it or
 * it is empty, so the call it serves fails rather than comparing against "".
 */
export async function secretOf(secret: SecretsStoreSecret, name: string): Promise<string> {
  const value = await secret.get();
  if (value.length === 0) {
    throw new Error(`The secret ${name} is empty`);
  }
  return value;
}

/** Whether `given` is `expected`, compared in constant time. */
export async function sameSecret(given: string, expected: string): Promise<boolean> {
  const digest = (value: string) => crypto.subtle.digest("SHA-256", encoder.encode(value));
  const [a, b] = await Promise.all([digest(given), digest(expected)]);
  return crypto.subtle.timingSafeEqual(a, b);
}

function bytesOfHex(hex: string): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(hex.length / 2);
  for (let index = 0; index < bytes.length; index++) {
    bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

async function hmacKey(appSecret: string) {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(appSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
}

const signaturePattern = /^sha256=([0-9a-f]{64})$/i;

/**
 * Whether `header` (`X-Hub-Signature-256`) is Meta's signature of the raw
 * webhook `body`: `sha256=` and the hex HMAC-SHA256 with the app secret.
 * Checked on the bytes, before parsing: re-serialized JSON would differ.
 */
export async function isSignedByMeta(
  body: Uint8Array<ArrayBuffer>,
  header: string | null,
  appSecret: string,
): Promise<boolean> {
  const hex = header?.match(signaturePattern)?.[1];
  if (!hex) {
    return false;
  }
  return crypto.subtle.verify("HMAC", await hmacKey(appSecret), bytesOfHex(hex), body);
}

function bytesOfBase64Url(text: string): Uint8Array<ArrayBuffer> | null {
  // Meta sends it unpadded; padding, if any, is dropped.
  const unpadded = text.replace(/=+$/, "");
  if (!/^[A-Za-z0-9_-]+$/.test(unpadded)) {
    return null;
  }
  const base64 = unpadded.replaceAll("-", "+").replaceAll("_", "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  try {
    return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
  } catch {
    return null;
  }
}

/** A signed request's payload: an object that names its algorithm, other fields read by the caller. */
const signedPayload = z.looseObject({ algorithm: z.string() });
export type SignedPayload = z.infer<typeof signedPayload>;

/**
 * The payload of a Facebook Login `signed_request`, `<signature>.<payload>`
 * in base64url, when its signature is the HMAC-SHA256 of the payload's
 * base64url text with the app secret and it says so (`HMAC-SHA256`); `null`
 * otherwise.
 */
export async function signedRequestPayload(
  signedRequest: string,
  appSecret: string,
): Promise<SignedPayload | null> {
  const [encodedSignature, encodedPayload, ...rest] = signedRequest.split(".");
  if (encodedSignature === undefined || encodedPayload === undefined || rest.length > 0) {
    return null;
  }
  const signature = bytesOfBase64Url(encodedSignature);
  const payloadBytes = bytesOfBase64Url(encodedPayload);
  if (!signature || !payloadBytes) {
    return null;
  }
  const signed = await crypto.subtle.verify(
    "HMAC",
    await hmacKey(appSecret),
    signature,
    encoder.encode(encodedPayload),
  );
  if (!signed) {
    return null;
  }
  let payload: unknown;
  try {
    payload = JSON.parse(
      new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(payloadBytes),
    );
  } catch {
    return null;
  }
  const fields = signedPayload.safeParse(payload).data;
  return fields?.algorithm.toUpperCase() === "HMAC-SHA256" ? fields : null;
}

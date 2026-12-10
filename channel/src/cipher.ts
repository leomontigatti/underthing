import type { Customer } from "./directory.ts";

// Each connection's key, derived with HKDF from the Worker secret
// `CHANNEL_ENCRYPTION_KEY` and the product and customer, so no two customers
// share a key and none is stored (as mirana's `encryption.ts` did per
// organization). A sealed value is bound to its customer and its purpose: one
// sealed for another customer, or as another kind of value, does not open.

/** What a sealed value is, bound into it so it opens only as that. */
export type SealedPurpose = "accessToken" | "pin";

export interface Cipher {
  seal(plaintext: string, purpose: SealedPurpose): Promise<string>;
  open(sealed: string, purpose: SealedPurpose): Promise<string>;
}

const format = "v1";
const ivBytes = 12;
const encoder = new TextEncoder();

function base64Of(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes));
}

function bytesOf(base64: string) {
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
}

/** The customer's cipher; throws when the Worker's key is missing or too short, so nothing is stored in clear. */
export async function cipherFor(secret: string | undefined, customer: Customer): Promise<Cipher> {
  if (!secret) {
    throw new Error("CHANNEL_ENCRYPTION_KEY is not set");
  }
  const master = bytesOf(secret);
  if (master.length < 32) {
    throw new Error("CHANNEL_ENCRYPTION_KEY must be at least 32 bytes, in base64");
  }
  const whose = JSON.stringify([customer.product, customer.customerId]);
  const base = await crypto.subtle.importKey("raw", master, "HKDF", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: new Uint8Array(),
      info: encoder.encode(`underthing-channel connection ${whose}`),
    },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  const additionalData = (purpose: SealedPurpose) => encoder.encode(`${whose} ${purpose}`);

  return {
    async seal(plaintext, purpose) {
      const iv = crypto.getRandomValues(new Uint8Array(ivBytes));
      const sealed = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv, additionalData: additionalData(purpose) },
        key,
        encoder.encode(plaintext),
      );
      const bytes = new Uint8Array(ivBytes + sealed.byteLength);
      bytes.set(iv);
      bytes.set(new Uint8Array(sealed), ivBytes);
      return `${format}:${base64Of(bytes)}`;
    },
    async open(sealed, purpose) {
      const [version, body] = sealed.split(":");
      if (version !== format || !body) {
        throw new Error("A sealed value is not in a format this cipher reads");
      }
      const bytes = bytesOf(body);
      const plaintext = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: bytes.slice(0, ivBytes), additionalData: additionalData(purpose) },
        key,
        bytes.slice(ivBytes),
      );
      return new TextDecoder().decode(plaintext);
    },
  };
}

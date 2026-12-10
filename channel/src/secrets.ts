// Comparing and checking what Meta signs with the app secret.

const encoder = new TextEncoder();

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

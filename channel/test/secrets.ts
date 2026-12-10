import { adminSecretsStore } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { beforeAll } from "vitest";

// The channel's Secrets Store secrets (`wrangler.jsonc`), made up, created in
// the local store before each file's tests (a `setupFiles` entry).
export const secretValues = {
  META_APP_SECRET: "the-app-secret",
  WHATSAPP_VERIFY_TOKEN: "the-verify-token",
  // 32 bytes in base64.
  CHANNEL_ENCRYPTION_KEY: btoa("k".repeat(32)),
};

type SecretName = keyof typeof secretValues;

// Each binding's name in the store (`wrangler.jsonc`): the store's list holds every secret in it.
const storeNames: Record<SecretName, string> = {
  META_APP_SECRET: "underthing-channel-meta-app-secret",
  WHATSAPP_VERIFY_TOKEN: "underthing-channel-whatsapp-verify-token",
  CHANNEL_ENCRYPTION_KEY: "underthing-channel-encryption-key",
};

function adminOf(name: SecretName) {
  return adminSecretsStore(env[name]);
}

async function idOf(admin: ReturnType<typeof adminOf>, name: SecretName) {
  const found = (await admin.list()).find((secret) => secret.name === storeNames[name]);
  return found?.metadata?.uuid;
}

/** Sets `name` to `value`, creating it in the local store when it is not there. */
export async function setSecret(name: SecretName, value: string): Promise<void> {
  using admin = adminOf(name);
  const id = await idOf(admin, name);
  await (id ? admin.update(value, id) : admin.create(value));
}

/** Deletes `name` from the local store, as an account that never created it. */
export async function deleteSecret(name: SecretName): Promise<void> {
  using admin = adminOf(name);
  const id = await idOf(admin, name);
  if (id) {
    await admin.delete(id);
  }
}

/** Sets every secret to its value in `secretValues`. */
export async function restoreSecrets(): Promise<void> {
  const names: SecretName[] = [
    "META_APP_SECRET",
    "WHATSAPP_VERIFY_TOKEN",
    "CHANNEL_ENCRYPTION_KEY",
  ];
  for (const name of names) {
    await setSecret(name, secretValues[name]);
  }
}

beforeAll(restoreSecrets);

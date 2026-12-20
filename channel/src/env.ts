import type { WhatsappConnection } from "./connection.ts";
import type { WhatsappDirectory } from "./directory.ts";
import type { ProductBinding } from "./products.ts";

// The Worker's bindings (`cloudflare.config.ts`), typed by hand: the `Env`
// `cf workers types` infers is left out (`scripts/worker-types.ts`). Each product's binding is
// `PRODUCT_<NAME>`, read by name in `products.ts`.
declare global {
  namespace Cloudflare {
    interface GlobalProps {
      mainModule: typeof import("./index.ts");
      durableNamespaces: "WhatsappDirectory" | "WhatsappConnection";
    }
    interface Env {
      DIRECTORY: DurableObjectNamespace<WhatsappDirectory>;
      CONNECTIONS: DurableObjectNamespace<WhatsappConnection>;
      /** Signs Meta's calls and exchanges signup codes (a Worker secret). */
      META_APP_SECRET?: string;
      /** Answers the webhook's handshake (a Worker secret). */
      WHATSAPP_VERIFY_TOKEN?: string;
      /** 32 bytes in base64, each connection's key is derived from (a Worker secret). */
      CHANNEL_ENCRYPTION_KEY?: string;
      META_APP_ID?: string;
      WHATSAPP_SIGNUP_CONFIG_ID?: string;
      /** Each product the channel serves (`products.ts`). */
      [product: `PRODUCT_${string}`]: ProductBinding | undefined;
    }
  }
}

export type Env = Cloudflare.Env;

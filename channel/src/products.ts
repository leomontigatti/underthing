import { contractVersion } from "@underthing/contract";
import type { ChannelEvent, ChannelProduct, DeliveryResult } from "@underthing/contract";

import type { Customer } from "./directory.ts";
import { log } from "./log.ts";

// The products the channel serves, each a Worker bound to this one as
// `PRODUCT_<NAME>` (`cloudflare.config.ts`), whose `ChannelProduct` entrypoint
// takes each customer's events (mirana's ADR-0019 § Synchronous delivery).

/** A product's binding: an RPC stub of its entrypoint. */
export type ProductBinding = Service<ChannelProduct & Rpc.WorkerEntrypointBranded>;

/** What a product's name may be: it is part of a binding's name. */
const productName = /^[a-z][a-z0-9_]*$/;

/** The product's binding, or `null` when the Worker has none for that name. */
export function productBinding(env: Cloudflare.Env, product: string): ProductBinding | null {
  if (!productName.test(product)) {
    return null;
  }
  return env[`PRODUCT_${product.toUpperCase()}`] ?? null;
}

/**
 * The events traced by Meta's id once stored, so one can be followed from
 * Meta to the product: one line each, never the history's many.
 */
const tracedKinds = new Set<ChannelEvent["kind"]>(["message", "edit", "revoke", "echo", "status"]);

/**
 * Hands `events` to the customer's product and waits for it to store them.
 * Whatever keeps it from storing them (no binding, a refusal, a throw) is a
 * failure, logged without content.
 */
export async function deliver(
  env: Cloudflare.Env,
  { product, customerId }: Customer,
  events: ChannelEvent[],
): Promise<DeliveryResult> {
  const binding = productBinding(env, product);
  if (!binding) {
    log.error("delivery", "no binding for the product", { product });
    return { ok: false, reason: "noProductBinding" };
  }
  // The product's reason and error are its own words, which could quote content: not logged.
  let result: DeliveryResult | undefined;
  try {
    result = await binding.deliverWhatsappEvents({ contractVersion, customerId, events });
  } catch {
    log.error("delivery", "the product threw", { product, customerId });
    return { ok: false, reason: "threw" };
  }
  if (result?.ok !== true) {
    log.error("delivery", "the product did not store the delivery", { product, customerId });
    return { ok: false, reason: "refused" };
  }
  for (const event of events) {
    if (tracedKinds.has(event.kind) && "whatsappId" in event) {
      log.info("delivery", "stored", {
        product,
        customerId,
        kind: event.kind,
        whatsappId: event.whatsappId,
      });
    }
  }
  return result;
}

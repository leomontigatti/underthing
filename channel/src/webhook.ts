import type { ChannelEvent } from "@underthing/contract";

import { connectionOf, isAccountEvent, isConnectionEvent, predatesSignup } from "./connection.ts";
import type { ConnectionEvent } from "./connection.ts";
import { directoryOf } from "./directory.ts";
import type { Customer } from "./directory.ts";
import { log } from "./log.ts";
import { deliver } from "./products.ts";
import { isSignedByMeta, sameSecret, secretOf } from "./secrets.ts";
import { readWebhook } from "./webhook-read.ts";
import type { ReadChange, Route } from "./webhook-read.ts";

// Meta's WhatsApp webhook (`/whatsapp/webhook`). Meta's signature is what lets
// a call in. Each change goes to the customer whose number or account it
// names (the directory); each customer's events of the call are handed to its
// product in Meta's order, and the call answers 200 only once every product
// stored them: otherwise 500, and Meta repeats the whole call for up to 7 days
// (mirana's ADR-0019 § Synchronous delivery). What no connection has is
// dropped with a 200 and a log line without content.

/** Meta's `GET` when the callback is set up: the challenge back, for the right verify token. */
async function answerHandshake(url: URL, verifyToken: string): Promise<Response> {
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token") ?? "";
  const challenge = url.searchParams.get("hub.challenge") ?? "";
  if (mode !== "subscribe" || !(await sameSecret(token, verifyToken))) {
    return new Response(null, { status: 403 });
  }
  return new Response(challenge, { headers: { "content-type": "text/plain" } });
}

/** Finds whose a route is, each id looked up once per call. */
function ownerFinder(env: Cloudflare.Env) {
  const directory = directoryOf(env);
  const found = new Map<string, Promise<Customer | null>>();
  return (route: Route) => {
    const key = "number" in route ? `number:${route.number}` : `account:${route.account}`;
    let owner = found.get(key);
    if (!owner) {
      owner =
        "number" in route
          ? directory.ownerOfNumber(route.number)
          : directory.ownerOfAccount(route.account);
      found.set(key, owner);
    }
    return owner;
  };
}

interface CustomerEvents {
  customer: Customer;
  events: ChannelEvent[];
  /** The connection's events, grouped by the route of the change they came in. */
  connectionChanges: { route: Route; events: ConnectionEvent[] }[];
}

/** The call's events by customer, in Meta's order, and how many changes went to no one. */
async function eventsByCustomer(env: Cloudflare.Env, changes: ReadChange[]) {
  const ownerOf = ownerFinder(env);
  const byCustomer = new Map<string, CustomerEvents>();
  let unrouted = 0;
  for (const change of changes) {
    if (change.events.length === 0) {
      continue;
    }
    const customer = change.route && (await ownerOf(change.route));
    if (!customer) {
      unrouted += 1;
      continue;
    }
    const key = JSON.stringify([customer.product, customer.customerId]);
    const ours = byCustomer.get(key) ?? { customer, events: [], connectionChanges: [] };
    // One by one: a change of many elements would pass the runtime's limit on arguments.
    for (const event of change.events) {
      ours.events.push(event);
    }
    const changing = change.events.filter(isConnectionEvent);
    if (change.route && changing.length > 0) {
      ours.connectionChanges.push({ route: change.route, events: changing });
    }
    byCustomer.set(key, ours);
  }
  return { byCustomer: [...byCustomer.values()], unrouted };
}

export async function handleWebhook(request: Request, env: Cloudflare.Env): Promise<Response> {
  if (request.method === "GET") {
    return answerHandshake(
      new URL(request.url),
      secretOf(env.WHATSAPP_VERIFY_TOKEN, "WHATSAPP_VERIFY_TOKEN"),
    );
  }
  if (request.method !== "POST") {
    return new Response(null, { status: 405 });
  }
  // Read before the body: a secret not set throws, a 500 Meta repeats until it is set.
  const appSecret = secretOf(env.META_APP_SECRET, "META_APP_SECRET");
  const body = new Uint8Array(await request.arrayBuffer());
  if (!(await isSignedByMeta(body, request.headers.get("x-hub-signature-256"), appSecret))) {
    return new Response(null, { status: 401 });
  }
  const changes = await readWebhook(new TextDecoder().decode(body), env.META_APP_ID || null);
  if (!changes) {
    log.warn("webhook", "dropped a signed call that is not Meta's webhook");
    return new Response(null, { status: 200 });
  }
  const { byCustomer, unrouted } = await eventsByCustomer(env, changes);
  if (unrouted > 0) {
    log.warn("webhook", "dropped changes for an id no connection has", { changes: unrouted });
  }
  const results = await Promise.all(
    byCustomer.map(async ({ customer, events, connectionChanges }) => {
      if (connectionChanges.length === 0 && !events.some(isAccountEvent)) {
        return deliver(env, customer, events);
      }
      // What the events change in the connection first, so the product reads it changed.
      const signupBeganAt = await connectionOf(env, customer).noteEvents(
        customer,
        connectionChanges,
      );
      const current = events.filter((event) => !predatesSignup(event, signupBeganAt));
      // All of them an earlier connection's: nothing to store, so nothing a product could refuse.
      return current.length === 0 ? { ok: true } : deliver(env, customer, current);
    }),
  );
  return new Response(null, { status: results.every((result) => result.ok) ? 200 : 500 });
}

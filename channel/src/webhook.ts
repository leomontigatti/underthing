import type { ChannelEvent } from "@underthing/contract";

import { connectionOf } from "./connection.ts";
import { directoryOf } from "./directory.ts";
import type { Customer } from "./directory.ts";
import { log } from "./log.ts";
import { deliver } from "./products.ts";
import { isSignedByMeta, sameSecret } from "./secrets.ts";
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
  /** The events that change the connection, each change's with the route it came by. */
  notes: { route: Route; events: ChannelEvent[] }[];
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
    const ours = byCustomer.get(key) ?? { customer, events: [], notes: [] };
    // One by one: a change of many elements would pass the runtime's limit on arguments.
    for (const event of change.events) {
      ours.events.push(event);
    }
    const notes = change.events.filter((event) => connectionKinds.has(event.kind));
    if (change.route && notes.length > 0) {
      ours.notes.push({ route: change.route, events: notes });
    }
    byCustomer.set(key, ours);
  }
  return { byCustomer: [...byCustomer.values()], unrouted };
}

/** The events that change the connection itself. */
const connectionKinds = new Set<ChannelEvent["kind"]>([
  "partnerRemoved",
  "accountOffboarded",
  "accountReconnected",
  "messagingLimit",
]);

/** Serves `/whatsapp/webhook`. */
export async function handleWebhook(request: Request, env: Cloudflare.Env): Promise<Response> {
  if (request.method === "GET") {
    return env.WHATSAPP_VERIFY_TOKEN
      ? answerHandshake(new URL(request.url), env.WHATSAPP_VERIFY_TOKEN)
      : new Response(null, { status: 404 });
  }
  if (request.method !== "POST") {
    return new Response(null, { status: 405 });
  }
  if (!env.META_APP_SECRET) {
    return new Response(null, { status: 404 });
  }
  const body = new Uint8Array(await request.arrayBuffer());
  if (
    !(await isSignedByMeta(body, request.headers.get("x-hub-signature-256"), env.META_APP_SECRET))
  ) {
    return new Response(null, { status: 401 });
  }
  const changes = await readWebhook(new TextDecoder().decode(body));
  if (!changes) {
    log.warn("webhook", "dropped a signed call that is not Meta's webhook");
    return new Response(null, { status: 200 });
  }
  const { byCustomer, unrouted } = await eventsByCustomer(env, changes);
  if (unrouted > 0) {
    log.warn("webhook", "dropped changes for an id no connection has", { changes: unrouted });
  }
  const results = await Promise.all(
    byCustomer.map(async ({ customer, events, notes }) => {
      // What the events change in the connection first, so the product reads it changed.
      for (const { route, events: changing } of notes) {
        await connectionOf(env, customer).noteEvents(customer, route, changing);
      }
      return deliver(env, customer, events);
    }),
  );
  return new Response(null, { status: results.every((result) => result.ok) ? 200 : 500 });
}

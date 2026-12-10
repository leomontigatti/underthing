import { connectionOf } from "./connection.ts";
import { directoryOf } from "./directory.ts";
import { log } from "./log.ts";
import { signedRequestPayload } from "./secrets.ts";

// Meta's deauthorize callback (`/meta/deauthorize`), the address Meta calls
// when a business removes underthing's app: a form with a `signed_request`,
// signed with the app secret, that names the Meta user who removed it. Every
// connection that user's signup made fails and drops its token, and its
// product is told (`partnerRemoved`), from the connection's outbox, since no
// webhook call carries it. The user is matched by the id `debug_token` gave
// for the signup's token (`connection.ts`).

/** Serves `/meta/deauthorize`. */
export async function handleDeauthorize(request: Request, env: Cloudflare.Env): Promise<Response> {
  if (request.method !== "POST") {
    return new Response(null, { status: 405 });
  }
  if (!env.META_APP_SECRET) {
    return new Response(null, { status: 404 });
  }
  let signedRequest: string | null = null;
  try {
    const form = await request.formData();
    const value = form.get("signed_request");
    signedRequest = typeof value === "string" ? value : null;
  } catch {
    signedRequest = null;
  }
  const payload = signedRequest && (await signedRequestPayload(signedRequest, env.META_APP_SECRET));
  if (!payload) {
    return new Response(null, { status: 401 });
  }
  const userId = payload.user_id;
  if (typeof userId !== "string" && typeof userId !== "number") {
    log.warn("deauthorize", "a signed request named no user");
    return new Response(null, { status: 200 });
  }
  const customers = await directoryOf(env).customersOfMetaUser(String(userId));
  if (customers.length === 0) {
    log.warn("deauthorize", "no connection was made by the user who removed the app");
  }
  for (const customer of customers) {
    await connectionOf(env, customer).removedByDeauthorize(customer);
    log.info("deauthorize", "a connection failed: its business removed the app", {
      product: customer.product,
      customerId: customer.customerId,
    });
  }
  return new Response(null, { status: 200 });
}

import { connectionOf } from "./connection.ts";
import { directoryOf } from "./directory.ts";
import { errorClass, log } from "./log.ts";
import { secretOf, signedRequestPayload } from "./secrets.ts";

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
  // A secret the store lacks throws, a 500.
  const appSecret = await secretOf(env.META_APP_SECRET, "META_APP_SECRET");
  let signedRequest: string | null;
  try {
    const form = await request.formData();
    const value = form.get("signed_request");
    signedRequest = typeof value === "string" ? value : null;
  } catch {
    signedRequest = null;
  }
  const payload = signedRequest && (await signedRequestPayload(signedRequest, appSecret));
  if (!payload) {
    return new Response(null, { status: 401 });
  }
  const userId = payload.user_id;
  if (typeof userId !== "string" || userId.length === 0) {
    log.warn("deauthorize", "a signed request named no user");
    return new Response(null, { status: 200 });
  }
  // When Meta signed it: without it, a connection made since could not be told from one made before.
  const issuedAt = payload.issued_at;
  if (typeof issuedAt !== "number" || !Number.isSafeInteger(issuedAt) || issuedAt <= 0) {
    log.warn("deauthorize", "a signed request said not when it was signed");
    return new Response(null, { status: 200 });
  }
  const customers = await directoryOf(env).customersOfMetaUser(userId);
  if (customers.length === 0) {
    log.warn("deauthorize", "no connection was made by the user who removed the app");
  }
  // Each on its own: one connection that fails does not keep the others from being told.
  const results = await Promise.allSettled(
    customers.map((customer) =>
      connectionOf(env, customer).removedByDeauthorize(customer, userId, issuedAt * 1000),
    ),
  );
  let failed = 0;
  results.forEach((result, index) => {
    const customer = customers[index];
    if (!customer) {
      return;
    }
    const fields = { product: customer.product, customerId: customer.customerId };
    if (result.status === "fulfilled") {
      log.info("deauthorize", "a connection's business removed the app", fields);
    } else {
      failed += 1;
      log.error("deauthorize", "a connection could not be failed", {
        ...fields,
        error: errorClass(result.reason),
      });
    }
  });
  // Answered 500 so Meta may call again, if it does: each connection that was failed already is left as it is.
  return new Response(null, { status: failed > 0 ? 500 : 200 });
}

import { log } from "./log.ts";
import { secretOf, signedRequestPayload } from "./secrets.ts";

// Meta's deauthorize callback (`/meta/deauthorize`): a form with a
// `signed_request`, signed with the app secret, sent when a person removes
// underthing's app from their own Facebook settings (Business Integrations).
// That removal leaves the signup's token working, so no connection changes. A
// business removing the app from its portfolio's connected apps revokes the
// token, and comes as the webhook's `PARTNER_APP_UNINSTALLED` (issue #18).

export async function handleDeauthorize(request: Request, env: Cloudflare.Env): Promise<Response> {
  if (request.method !== "POST") {
    return new Response(null, { status: 405 });
  }
  const appSecret = secretOf(env.META_APP_SECRET, "META_APP_SECRET");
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
  log.info("deauthorize", "a person removed the app from their business integrations");
  return new Response(null, { status: 200 });
}

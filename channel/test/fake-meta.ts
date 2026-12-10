import { vi } from "vitest";
import type { z } from "zod";

// Meta, faked at `fetch` for the tests: the channel's objects run in the tests'
// isolate, so stubbing the global reaches the Graph API client. Each route is
// `METHOD path` (the Graph API's version left out, or a whole URL for another
// host); a call with no route answers Meta's error, so a test sees it.

export interface MetaCall {
  method: string;
  path: string;
  query: URLSearchParams;
  authorization: string | null;
  range: string | null;
  body: unknown;
}

type Route = (call: MetaCall) => Response | Promise<Response>;

/** The body of `call`, read as `shape`; throws when there is no call or it does not read. */
export function bodyOf<T extends z.ZodType>(call: MetaCall | undefined, shape: T): z.output<T> {
  return shape.parse(call?.body);
}

export function json(body: unknown, status = 200) {
  return Response.json(body, { status });
}

export function metaError(code: number, message: string, status = 400) {
  return json({ error: { code, message, type: "OAuthException" } }, status);
}

export function fakeMeta(routes: Record<string, Route>) {
  const calls: MetaCall[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const path =
      url.hostname === "graph.facebook.com"
        ? url.pathname.replace(/^\/v\d+\.\d+/, "")
        : `${url.origin}${url.pathname}`;
    const text = await request.text();
    const call: MetaCall = {
      method: request.method,
      path,
      query: url.searchParams,
      authorization: request.headers.get("authorization"),
      range: request.headers.get("range"),
      body: text ? JSON.parse(text) : undefined,
    };
    calls.push(call);
    const route = routes[`${request.method} ${path}`];
    return route ? route(call) : metaError(100, `No fake route for ${request.method} ${path}`);
  });
  return {
    calls,
    paths: () => calls.map((call) => `${call.method} ${call.path}`),
    restore: () => vi.unstubAllGlobals(),
  };
}

/** Meta's answers to a whole signup of `phoneNumberId` on `accountId`, which a test overrides route by route. */
export function signupRoutes(
  accountId: string,
  phoneNumberId: string,
  token = "EAAG-business-token",
) {
  return {
    "GET /oauth/access_token": () => json({ access_token: token, token_type: "bearer" }),
    "GET /debug_token": () => json({ data: { user_id: "meta-user-1", is_valid: true } }),
    [`GET /${accountId}/phone_numbers`]: () =>
      json({
        data: [
          { id: phoneNumberId, display_phone_number: "+54 9 351 555-0100", is_on_biz_app: false },
        ],
      }),
    [`GET /${phoneNumberId}`]: () =>
      json({ whatsapp_business_manager_messaging_limit: "TIER_250", id: phoneNumberId }),
    [`POST /${phoneNumberId}/register`]: () => json({ success: true }),
    [`POST /${accountId}/subscribed_apps`]: () => json({ success: true }),
    [`POST /${phoneNumberId}/smb_app_data`]: () =>
      json({ messaging_product: "whatsapp", request_id: "r1" }),
  };
}

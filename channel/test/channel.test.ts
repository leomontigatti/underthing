import { env } from "cloudflare:workers";
import { runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import type { Recipient, SignupFinish } from "@underthing/contract";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { connectionOf } from "../src/connection.ts";
import { directoryOf } from "../src/directory.ts";
import { bodyOf, fakeMeta, json, metaError, signupRoutes } from "./fake-meta.ts";
import { fakeProduct } from "./fake-product.ts";
import { entryAt, freshId, numberChange, postWebhook, textMessage, webhookOf } from "./meta.ts";

const token = "EAAG-business-token";

/** The channel as a product reaches it, through a binding whose props name the product (`vitest.config.ts`). */
function channel(
  binding: "CHANNEL_AS_FAKE" | "CHANNEL_AS_STRANGER" | "CHANNEL_AS_FAKE_V2" = "CHANNEL_AS_FAKE",
) {
  return env[binding];
}

function freshCustomer() {
  return { customerId: `customer-${freshId()}`, phoneNumberId: freshId(), accountId: freshId() };
}

function cloudApiFinish(accountId: string, phoneNumberId: string | null): SignupFinish {
  return { mode: "cloudApi", code: "the-code", businessAccountId: accountId, phoneNumberId };
}

/**
 * The message of the error an RPC call rejects with. Not `expect(...).rejects`:
 * it leaves the RPC's pipelined promise unhandled, which the pool reports.
 */
function failure(call: Promise<unknown>): Promise<string> {
  return call.then(
    () => "resolved",
    (error: unknown) => (error instanceof Error ? error.message : String(error)),
  );
}

let meta: ReturnType<typeof fakeMeta> | null = null;

beforeEach(() => {
  fakeProduct.reset();
});

afterEach(() => {
  meta?.restore();
  meta = null;
  vi.useRealTimers();
});

/** Signs a fresh customer up with a new number, Meta answering every call. */
async function connected(
  routes: Parameters<typeof fakeMeta>[0] = {},
  mode: SignupFinish["mode"] = "cloudApi",
) {
  const customer = freshCustomer();
  meta = fakeMeta({ ...signupRoutes(customer.accountId, customer.phoneNumberId), ...routes });
  const result = await channel().finishSignup(customer.customerId, {
    ...cloudApiFinish(customer.accountId, customer.phoneNumberId),
    mode,
  });
  if (!result.ok) {
    throw new Error(`signup refused: ${result.reason}`);
  }
  return { ...customer, connection: result.connection };
}

/** A new fake Meta with `routes`; the earlier fake keeps the calls it saw. */
function replaceMetaRoutes(routes: Parameters<typeof fakeMeta>[0]) {
  meta?.restore();
  meta = fakeMeta(routes);
  return meta;
}

describe("the binding's props", () => {
  it("launches signup with the app's ids for a product the channel serves", async () => {
    expect(await channel().signupLaunch()).toEqual({
      appId: "1234567890",
      configurationId: "987654321",
    });
  });

  it("refuses a product with no binding, and another contract version", async () => {
    expect(await failure(channel("CHANNEL_AS_STRANGER").signupLaunch())).toMatch(/no product/);
    expect(await failure(channel("CHANNEL_AS_FAKE_V2").connection("c"))).toMatch(/version 1/);
  });
});

describe("signup of a new number", () => {
  it("exchanges the code, checks the number, registers it with a PIN and subscribes the app", async () => {
    const { customerId, phoneNumberId, accountId, connection } = await connected();

    expect(connection).toEqual({
      mode: "cloudApi",
      phoneNumberId,
      businessAccountId: accountId,
      displayNumber: "+54 9 351 555-0100",
      messagingLimit: "TIER_250",
      state: "connected",
      failureReason: null,
      connectedAt: expect.any(Number),
    });
    expect(meta?.paths()).toEqual([
      "GET /oauth/access_token",
      `GET /${accountId}/phone_numbers`,
      `GET /${phoneNumberId}`,
      "GET /debug_token",
      `POST /${phoneNumberId}/register`,
      `POST /${accountId}/subscribed_apps`,
    ]);
    const register = meta?.calls.find((call) => call.path.endsWith("/register"));
    expect(register?.body).toEqual({
      messaging_product: "whatsapp",
      pin: expect.stringMatching(/^\d{6}$/),
    });
    expect(register?.authorization).toBe(`Bearer ${token}`);
    expect(await directoryOf(env).ownerOfNumber(phoneNumberId)).toEqual({
      product: "fake",
      customerId,
    });
    expect(await channel().connection(customerId)).toEqual(connection);
  });

  it("keeps the token sealed, never in a result", async () => {
    const { customerId, connection } = await connected();
    const stub = connectionOf(env, { product: "fake", customerId });

    const stored = await runInDurableObject(stub, (_, state) =>
      state.storage.sql.exec<{ access_token: string }>("SELECT access_token FROM connection").one(),
    );

    expect(stored.access_token).toMatch(/^v1:/);
    expect(stored.access_token).not.toContain(token);
    expect(JSON.stringify(connection)).not.toContain(token);
  });

  it("refuses a number the account does not have, and claims nothing", async () => {
    const customer = freshCustomer();
    meta = fakeMeta({
      ...signupRoutes(customer.accountId, customer.phoneNumberId),
      [`GET /${customer.accountId}/phone_numbers`]: () => json({ data: [] }),
    });

    const result = await channel().finishSignup(
      customer.customerId,
      cloudApiFinish(customer.accountId, customer.phoneNumberId),
    );

    expect(result).toEqual({ ok: false, reason: "numberNotInAccount" });
    expect(await directoryOf(env).ownerOfNumber(customer.phoneNumberId)).toBeNull();
  });

  it("refuses a number another customer has before asking Meta anything", async () => {
    const taken = await connected();
    const other = freshCustomer();
    replaceMetaRoutes({});

    const result = await channel().finishSignup(
      other.customerId,
      cloudApiFinish(other.accountId, taken.phoneNumberId),
    );

    expect(result).toEqual({ ok: false, reason: "numberTaken" });
    expect(meta?.calls).toEqual([]);
  });

  it("gives back Meta's refusal to register, and maps nothing", async () => {
    const customer = freshCustomer();
    meta = fakeMeta({
      ...signupRoutes(customer.accountId, customer.phoneNumberId),
      [`POST /${customer.phoneNumberId}/register`]: () =>
        metaError(133005, "Two step verification PIN Mismatch"),
    });

    const result = await channel().finishSignup(
      customer.customerId,
      cloudApiFinish(customer.accountId, customer.phoneNumberId),
    );

    expect(result).toEqual({
      ok: false,
      reason: "metaRefused",
      metaError: { code: 133005, message: "Two step verification PIN Mismatch" },
    });
    expect(await directoryOf(env).ownerOfNumber(customer.phoneNumberId)).toBeNull();
    expect(await channel().connection(customer.customerId)).toBeNull();
  });

  it("refuses a finish Embedded Signup does not give", async () => {
    expect(
      await channel().finishSignup("c", {
        mode: "cloudApi",
        code: "x",
        businessAccountId: "1",
        phoneNumberId: null,
      }),
    ).toEqual({ ok: false, reason: "invalidFinish" });
  });
});

describe("signup in coexistence", () => {
  it("reads the number from the account, does not register it, and asks for contacts and history at once", async () => {
    const customer = freshCustomer();
    meta = fakeMeta({
      ...signupRoutes(customer.accountId, customer.phoneNumberId),
      [`GET /${customer.accountId}/phone_numbers`]: () =>
        json({
          data: [
            { id: freshId(), display_phone_number: "+1 555 0101", is_on_biz_app: false },
            {
              id: customer.phoneNumberId,
              display_phone_number: "+54 9 351 555-0100",
              is_on_biz_app: true,
            },
          ],
        }),
    });

    const result = await channel().finishSignup(customer.customerId, {
      mode: "coexistence",
      code: "the-code",
      businessAccountId: customer.accountId,
      phoneNumberId: null,
    });

    expect(result.ok && result.connection).toEqual(
      expect.objectContaining({ mode: "coexistence", phoneNumberId: customer.phoneNumberId }),
    );
    expect(meta.paths().filter((path) => path.startsWith("POST"))).toEqual([
      `POST /${customer.accountId}/subscribed_apps`,
      `POST /${customer.phoneNumberId}/smb_app_data`,
      `POST /${customer.phoneNumberId}/smb_app_data`,
    ]);
    expect(
      meta.calls.filter((call) => call.path.endsWith("smb_app_data")).map((call) => call.body),
    ).toEqual([
      { messaging_product: "whatsapp", sync_type: "smb_app_state_sync" },
      { messaging_product: "whatsapp", sync_type: "history" },
    ]);
  });

  it("asks again, from the alarm, for a sync Meta did not take", async () => {
    const customer = freshCustomer();
    meta = fakeMeta({
      ...signupRoutes(customer.accountId, customer.phoneNumberId),
      [`POST /${customer.phoneNumberId}/smb_app_data`]: (call) =>
        bodyOf(call, z.object({ sync_type: z.string() })).sync_type === "history"
          ? json({}, 503)
          : json({ request_id: "r1" }),
    });
    const result = await channel().finishSignup(customer.customerId, {
      mode: "coexistence",
      code: "the-code",
      businessAccountId: customer.accountId,
      phoneNumberId: customer.phoneNumberId,
    });
    const stub = connectionOf(env, { product: "fake", customerId: customer.customerId });
    // The retry is due in 30 seconds: bring it forward.
    await runInDurableObject(stub, (_, state) => {
      state.storage.sql.exec("UPDATE pending_sync SET next_at = 0");
    });
    const retried = replaceMetaRoutes({
      [`POST /${customer.phoneNumberId}/smb_app_data`]: () => json({ request_id: "r2" }),
    });

    await runDurableObjectAlarm(stub);

    expect(result.ok).toBe(true);
    expect(retried.calls.map((call) => call.body)).toEqual([
      { messaging_product: "whatsapp", sync_type: "history" },
    ]);
    expect(
      await runInDurableObject(stub, (_, state) =>
        state.storage.sql.exec("SELECT * FROM pending_sync").toArray(),
      ),
    ).toEqual([]);
  });
});

describe("sending", () => {
  it("sends text to a number or to a business-scoped user id", async () => {
    const { customerId, phoneNumberId } = await connected();
    const sends = replaceMetaRoutes({
      [`POST /${phoneNumberId}/messages`]: (call) =>
        bodyOf(call, z.object({ to: z.string().optional() })).to
          ? json({
              contacts: [{ input: "5493514440000", wa_id: "5493514440000" }],
              messages: [{ id: "wamid.1" }],
            })
          : json({
              contacts: [{ input: "AR.111", user_id: "AR.111" }],
              messages: [{ id: "wamid.2" }],
            }),
    });

    const results = [
      await channel().sendText(customerId, { to: { phone: "+5493514440000" }, text: "hola" }),
      await channel().sendText(customerId, { to: { userId: "AR.111" }, text: "hola" }),
    ];

    expect(results).toEqual([
      {
        ok: true,
        messageId: "wamid.1",
        recipient: { phone: "+5493514440000", userId: null, username: null },
      },
      {
        ok: true,
        messageId: "wamid.2",
        recipient: { phone: null, userId: "AR.111", username: null },
      },
    ]);
    expect(sends.calls.map((call) => call.body)).toEqual([
      expect.objectContaining({
        to: "5493514440000",
        type: "text",
        text: { body: "hola", preview_url: false },
      }),
      expect.objectContaining({ recipient: "AR.111", type: "text" }),
    ]);
  });

  it("sends a template with its variables and button payloads", async () => {
    const { customerId, phoneNumberId } = await connected();
    const sends = replaceMetaRoutes({
      [`POST /${phoneNumberId}/messages`]: () => json({ messages: [{ id: "wamid.T" }] }),
    });

    await channel().sendTemplate(customerId, {
      to: { phone: "+5493514440000" },
      templateName: "recordatorio",
      languageCode: "es_AR",
      parameters: [{ name: "paciente", value: "Laura" }],
      buttonPayloads: [{ index: 0, payload: "confirm:1" }],
    });

    expect(sends.calls[0]?.body).toEqual(
      expect.objectContaining({
        type: "template",
        template: {
          name: "recordatorio",
          language: { code: "es_AR" },
          components: [
            {
              type: "body",
              parameters: [{ type: "text", parameter_name: "paciente", text: "Laura" }],
            },
            {
              type: "button",
              sub_type: "quick_reply",
              index: 0,
              parameters: [{ type: "payload", payload: "confirm:1" }],
            },
          ],
        },
      }),
    );
  });

  it("answers notConnected for a customer with no connection", async () => {
    expect(
      await channel().sendText(`nobody-${freshId()}`, { to: { phone: "+1" }, text: "x" }),
    ).toEqual({
      ok: false,
      reason: "notConnected",
    });
  });

  it("shows typing on the user's message", async () => {
    const { customerId, phoneNumberId } = await connected();
    const typing = replaceMetaRoutes({
      [`POST /${phoneNumberId}/messages`]: () => json({ success: true }),
    });

    expect(await channel().showTyping(customerId, "wamid.U")).toEqual({ ok: true });
    expect(typing.calls[0]?.body).toEqual({
      messaging_product: "whatsapp",
      status: "read",
      message_id: "wamid.U",
      typing_indicator: { type: "text" },
    });
  });
});

describe("a refused token", () => {
  it("fails the connection with Meta's words and tells the product, from the alarm", async () => {
    const { customerId, phoneNumberId, connection } = await connected();
    replaceMetaRoutes({
      [`POST /${phoneNumberId}/messages`]: () => metaError(190, "Error validating access token"),
    });

    const sent = await channel().sendText(customerId, { to: { phone: "+1" }, text: "x" });
    await runDurableObjectAlarm(connectionOf(env, { product: "fake", customerId }));
    await vi.waitFor(() => expect(fakeProduct.deliveries).toHaveLength(1));

    expect(sent).toEqual({
      ok: false,
      reason: "metaRefused",
      metaError: { code: 190, message: "Error validating access token" },
    });
    expect(await channel().connection(customerId)).toEqual(
      expect.objectContaining({ state: "failed", failureReason: "Error validating access token" }),
    );
    expect(await channel().sendText(customerId, { to: { phone: "+1" }, text: "x" })).toEqual({
      ok: false,
      reason: "connectionFailed",
    });
    expect(fakeProduct.deliveries).toEqual([
      {
        contractVersion: 1,
        customerId,
        events: [
          {
            kind: "tokenRefused",
            phoneNumberId,
            connectedAt: connection.connectedAt,
            code: 190,
            message: "Error validating access token",
          },
        ],
      },
    ]);
  });

  it("keeps the event while the product does not store it", async () => {
    const { customerId, phoneNumberId } = await connected();
    replaceMetaRoutes({ [`POST /${phoneNumberId}/messages`]: () => metaError(190, "expired") });
    fakeProduct.answers.set(customerId, { ok: false, reason: "busy" });
    const stub = connectionOf(env, { product: "fake", customerId });

    await channel().sendText(customerId, { to: { phone: "+1" }, text: "x" });
    // Workerd runs the alarm due now by itself; the test waits for its attempt.
    await runDurableObjectAlarm(stub);
    const waiting = await vi.waitFor(async () => {
      const state = await runInDurableObject(stub, async (_, storage) => ({
        events: storage.storage.sql.exec("SELECT attempts FROM outbox").toArray(),
        alarm: await storage.storage.getAlarm(),
      }));
      expect(state.events).toEqual([{ attempts: 1 }]);
      return state;
    });

    expect(waiting.alarm).toEqual(expect.any(Number));
  });

  it("changes nothing for an error that is not about the token", async () => {
    const { customerId, phoneNumberId } = await connected();
    replaceMetaRoutes({
      [`POST /${phoneNumberId}/messages`]: () => metaError(131047, "Re-engagement message"),
    });

    await channel().sendText(customerId, { to: { phone: "+1" }, text: "x" });

    expect((await channel().connection(customerId))?.state).toBe("connected");
  });
});

describe("media", () => {
  it("streams a media's bytes from Meta's host, with the range asked for", async () => {
    const { customerId } = await connected();
    const host = "https://lookaside.fbsbx.com/whatsapp_business/attachments/";
    const media = replaceMetaRoutes({
      "GET /777": () => json({ url: `${host}?mid=777`, mime_type: "audio/ogg" }),
      [`GET ${host}`]: () =>
        new Response("abc", {
          status: 206,
          headers: {
            "content-length": "3",
            "accept-ranges": "bytes",
            "content-range": "bytes 0-2/10",
          },
        }),
    });

    const result = await channel().openMedia(customerId, "777", "bytes=0-2");

    expect(result.ok && { ...result, body: await new Response(result.body).text() }).toEqual({
      ok: true,
      mimeType: "audio/ogg",
      body: "abc",
      partial: true,
      length: "3",
      acceptRanges: "bytes",
      contentRange: "bytes 0-2/10",
    });
    expect(media.calls[1]).toEqual(
      expect.objectContaining({ range: "bytes=0-2", authorization: `Bearer ${token}` }),
    );
  });

  it("refuses to send the token to a host that is not Meta's", async () => {
    const { customerId } = await connected();
    const media = replaceMetaRoutes({
      "GET /778": () => json({ url: "https://evil.example/x", mime_type: "image/jpeg" }),
    });

    expect(await failure(channel().openMedia(customerId, "778", null))).toMatch(/another host/);
    expect(media.calls).toHaveLength(1);
  });
});

describe("templates", () => {
  it("submits a utility template with named examples and buttons, and reads its verdict", async () => {
    const { customerId, accountId } = await connected();
    const templates = replaceMetaRoutes({
      [`POST /${accountId}/message_templates`]: () => json({ id: "555", status: "PENDING" }),
      "GET /555": () => json({ status: "REJECTED", rejected_reason: "INVALID_FORMAT" }),
    });

    const created = await channel().createTemplate(customerId, {
      name: "recordatorio",
      languageCode: "es_AR",
      body: "Hola {{paciente}}",
      examples: [{ name: "paciente", example: "Laura" }],
      buttons: ["Confirmo"],
    });
    const read = await channel().readTemplate(customerId, "555");

    expect([created, read]).toEqual([
      { ok: true, templateId: "555", status: "PENDING" },
      { ok: true, status: "REJECTED", rejectedReason: "INVALID_FORMAT" },
    ]);
    expect(templates.calls[0]?.body).toEqual({
      name: "recordatorio",
      language: "es_AR",
      category: "UTILITY",
      parameter_format: "NAMED",
      components: [
        {
          type: "BODY",
          text: "Hola {{paciente}}",
          example: { body_text_named_params: [{ param_name: "paciente", example: "Laura" }] },
        },
        { type: "BUTTONS", buttons: [{ type: "QUICK_REPLY", text: "Confirmo" }] },
      ],
    });
  });

  it("lists every template name, page by page", async () => {
    const { customerId, accountId } = await connected();
    const next = `https://graph.facebook.com/v26.0/${accountId}/message_templates?after=x`;
    let page = 0;
    replaceMetaRoutes({
      [`GET /${accountId}/message_templates`]: () =>
        (page += 1) === 1
          ? json({ data: [{ name: "a" }], paging: { next } })
          : json({ data: [{ name: "b" }] }),
    });

    expect(await channel().templateNames(customerId)).toEqual({ ok: true, names: ["a", "b"] });
  });
});

describe("disconnecting", () => {
  it("forgets the connection and the number, and registers the number again with the same PIN", async () => {
    const { customerId, phoneNumberId, accountId } = await connected();
    const firstPin = bodyOf(
      meta?.calls.find((call) => call.path.endsWith("/register")),
      z.object({ pin: z.string() }),
    ).pin;

    await channel().disconnect(customerId);
    const forgotten = [
      await channel().connection(customerId),
      await directoryOf(env).ownerOfNumber(phoneNumberId),
    ];
    const again = replaceMetaRoutes(signupRoutes(accountId, phoneNumberId));
    await channel().finishSignup(customerId, cloudApiFinish(accountId, phoneNumberId));

    expect(forgotten).toEqual([null, null]);
    expect(again.calls.find((call) => call.path.endsWith("/register"))?.body).toEqual({
      messaging_product: "whatsapp",
      pin: firstPin,
    });
  });
});

describe("what the webhook changes in the connection", () => {
  it("fails it on a partner's removal, before the product hears of it", async () => {
    const { customerId, accountId } = await connected();

    await postWebhook(
      webhookOf({
        account: accountId,
        field: "account_update",
        value: {
          event: "PARTNER_REMOVED",
          disconnection_info: { reason: "ACCOUNT_DISCONNECTED", initiated_by: "USER" },
        },
      }),
    );

    expect(await channel().connection(customerId)).toEqual(
      expect.objectContaining({ state: "failed", failureReason: "ACCOUNT_DISCONNECTED" }),
    );
    expect(fakeProduct.deliveries[0]?.events).toEqual([
      { kind: "partnerRemoved", reason: "ACCOUNT_DISCONNECTED", initiatedBy: "USER", at: entryAt },
    ]);
  });

  it("fails it when the business uninstalls underthing's app, and leaves it for another app's or an unnamed account", async () => {
    const { customerId, accountId } = await connected();
    const uninstalled = (wabaInfo: {
      waba_id?: string;
      owner_business_id: string;
      partner_app_id: string;
    }) =>
      postWebhook(
        webhookOf({
          account: accountId,
          field: "account_update",
          value: { event: "PARTNER_APP_UNINSTALLED", waba_info: wabaInfo },
        }),
      );
    const ours = env.META_APP_ID ?? "";

    await uninstalled({ waba_id: accountId, owner_business_id: "1", partner_app_id: "987654321" });
    await uninstalled({ owner_business_id: "1", partner_app_id: ours });
    const before = (await channel().connection(customerId))?.state;
    await uninstalled({ waba_id: accountId, owner_business_id: "1", partner_app_id: ours });

    expect(before).toBe("connected");
    expect(fakeProduct.deliveries.slice(0, 2).map((delivery) => delivery.events)).toEqual([
      [expect.objectContaining({ kind: "rejected", issues: ["event"] })],
      [expect.objectContaining({ kind: "rejected", issues: ["waba_info.waba_id"] })],
    ]);
    expect(await channel().connection(customerId)).toEqual(
      expect.objectContaining({ state: "failed", failureReason: "PARTNER_APP_UNINSTALLED" }),
    );
    expect(await channel().sendText(customerId, { to: { phone: "+1" }, text: "x" })).toEqual({
      ok: false,
      reason: "connectionFailed",
    });
    expect(fakeProduct.deliveries[2]?.events).toEqual([
      { kind: "partnerRemoved", reason: "PARTNER_APP_UNINSTALLED", initiatedBy: null, at: entryAt },
    ]);
  });

  it("holds a coexistence number while offboarded, and resumes it when it reconnects", async () => {
    const { customerId, accountId } = await connected({}, "coexistence");
    const lifecycle = (event: string) =>
      postWebhook(webhookOf({ account: accountId, field: "account_update", value: { event } }));

    await lifecycle("ACCOUNT_OFFBOARDED");
    const offboarded = await channel().connection(customerId);
    const send = await channel().sendText(customerId, { to: { phone: "+1" }, text: "x" });
    await lifecycle("ACCOUNT_RECONNECTED");

    expect([offboarded?.state, send]).toEqual([
      "offboarded",
      { ok: false, reason: "connectionFailed" },
    ]);
    expect((await channel().connection(customerId))?.state).toBe("connected");
  });

  it("keeps a new messaging limit", async () => {
    const { customerId, accountId } = await connected();

    await postWebhook(
      webhookOf({
        account: accountId,
        field: "phone_number_quality_update",
        value: { current_limit: "TIER_1K" },
      }),
    );

    expect((await channel().connection(customerId))?.messagingLimit).toBe("TIER_1K");
  });
});

describe("what the reviews found", () => {
  it("keeps the PIN Meta registered when subscribing then fails, and registers again with it", async () => {
    const customer = freshCustomer();
    meta = fakeMeta({
      ...signupRoutes(customer.accountId, customer.phoneNumberId),
      [`POST /${customer.accountId}/subscribed_apps`]: () => metaError(100, "Try again"),
    });
    const finish = cloudApiFinish(customer.accountId, customer.phoneNumberId);
    const failed = await channel().finishSignup(customer.customerId, finish);
    const firstPin = bodyOf(
      meta.calls.find((call) => call.path.endsWith("/register")),
      z.object({ pin: z.string() }),
    ).pin;
    const again = replaceMetaRoutes(signupRoutes(customer.accountId, customer.phoneNumberId));

    await channel().finishSignup(customer.customerId, finish);

    expect(failed.ok).toBe(false);
    expect(again.calls.find((call) => call.path.endsWith("/register"))?.body).toEqual({
      messaging_product: "whatsapp",
      pin: firstPin,
    });
  });

  it("maps the earlier number again when a replacement signup fails", async () => {
    const first = await connected();
    const other = { phoneNumberId: freshId(), accountId: freshId() };
    replaceMetaRoutes({
      ...signupRoutes(other.accountId, other.phoneNumberId),
      [`POST /${other.phoneNumberId}/register`]: () => metaError(133005, "PIN mismatch"),
    });

    await channel().finishSignup(
      first.customerId,
      cloudApiFinish(other.accountId, other.phoneNumberId),
    );

    const directory = directoryOf(env);
    expect([
      await directory.ownerOfNumber(first.phoneNumberId),
      await directory.ownerOfNumber(other.phoneNumberId),
    ]).toEqual([{ product: "fake", customerId: first.customerId }, null]);
    expect((await channel().connection(first.customerId))?.phoneNumberId).toBe(first.phoneNumberId);
  });

  it("does not deliver a late refusal of a token a new signup replaced", async () => {
    const { customerId, phoneNumberId, accountId } = await connected();
    let tokens = 0;
    replaceMetaRoutes({
      ...signupRoutes(accountId, phoneNumberId),
      "GET /oauth/access_token": () => json({ access_token: `EAAG-new-token-${(tokens += 1)}` }),
      // While Meta answers the send, the customer signs up again; then Meta refuses the old token.
      [`POST /${phoneNumberId}/messages`]: async () => {
        await channel().finishSignup(customerId, cloudApiFinish(accountId, phoneNumberId));
        return metaError(190, "Error validating access token");
      },
    });

    const sent = await channel().sendText(customerId, { to: { phone: "+1" }, text: "x" });

    expect(sent.ok).toBe(false);
    expect(tokens).toBe(1);
    expect((await channel().connection(customerId))?.state).toBe("connected");
    const outbox = await runInDurableObject(
      connectionOf(env, { product: "fake", customerId }),
      (_, state) => state.storage.sql.exec("SELECT * FROM outbox").toArray(),
    );
    expect(outbox).toEqual([]);
  });

  it("ignores a lifecycle event of an account the connection no longer has", async () => {
    const { customerId, accountId, phoneNumberId } = await connected();
    const other = { phoneNumberId: freshId(), accountId: freshId() };
    replaceMetaRoutes(signupRoutes(other.accountId, other.phoneNumberId));
    await channel().finishSignup(customerId, cloudApiFinish(other.accountId, other.phoneNumberId));
    // The old account is no longer in the directory: map it back to reach the customer.
    await directoryOf(env).claim({
      product: "fake",
      customerId: `old-${customerId}`,
      phoneNumberId,
      businessAccountId: accountId,
      metaUserId: null,
    });

    const stub = connectionOf(env, { product: "fake", customerId });
    await stub.noteEvents({ product: "fake", customerId }, [
      {
        route: { account: accountId },
        events: [{ kind: "partnerRemoved", reason: null, initiatedBy: null }],
      },
    ]);

    expect((await channel().connection(customerId))?.state).toBe("connected");
  });

  it("schedules the alarm by the outbox's first event, not one waiting behind it", async () => {
    const { customerId } = await connected();
    const stub = connectionOf(env, { product: "fake", customerId });
    const later = Date.now() + 3_600_000;

    const alarm = await runInDurableObject(stub, async (instance, state) => {
      state.storage.sql.exec(
        "INSERT INTO outbox (event, created_at, attempts, next_at) VALUES ('{}', 0, 1, ?), ('{}', 0, 0, 0)",
        later,
      );
      await state.storage.deleteAlarm();
      await instance.alarm();
      return state.storage.getAlarm();
    });

    expect(alarm).toBe(later);
  });

  it("asks for a sync again after a failure, and stops when Meta says it never will", async () => {
    const customer = freshCustomer();
    meta = fakeMeta({
      ...signupRoutes(customer.accountId, customer.phoneNumberId),
      [`POST /${customer.phoneNumberId}/smb_app_data`]: (call) =>
        bodyOf(call, z.object({ sync_type: z.string() })).sync_type === "history"
          ? metaError(2593108, "History sync window expired")
          : json({}, 503),
    });

    await channel().finishSignup(customer.customerId, {
      mode: "coexistence",
      code: "the-code",
      businessAccountId: customer.accountId,
      phoneNumberId: customer.phoneNumberId,
    });

    const pending = await runInDurableObject(
      connectionOf(env, { product: "fake", customerId: customer.customerId }),
      (_, state) =>
        state.storage.sql.exec("SELECT sync_type, attempts FROM pending_sync").toArray(),
    );
    expect(pending).toEqual([{ sync_type: "smb_app_state_sync", attempts: 1 }]);
  });

  it("refuses coexistence on an account with several numbers, none of them the app's", async () => {
    const customer = freshCustomer();
    meta = fakeMeta({
      ...signupRoutes(customer.accountId, customer.phoneNumberId),
      [`GET /${customer.accountId}/phone_numbers`]: () =>
        json({
          data: [
            { id: freshId(), display_phone_number: "+1 555 0101" },
            { id: freshId(), display_phone_number: "+1 555 0102" },
          ],
        }),
    });

    const result = await channel().finishSignup(customer.customerId, {
      mode: "coexistence",
      code: "the-code",
      businessAccountId: customer.accountId,
      phoneNumberId: null,
    });

    expect(result).toEqual({ ok: false, reason: "numberNotInAccount" });
  });

  it("follows a media redirect only to Meta's hosts, and names the number", async () => {
    const { customerId, phoneNumberId } = await connected();
    const media = replaceMetaRoutes({
      "GET /779": () => json({ url: "https://lookaside.fbsbx.com/a", mime_type: "image/jpeg" }),
      "GET https://lookaside.fbsbx.com/a": () =>
        new Response(null, { status: 302, headers: { location: "https://evil.example/b" } }),
    });

    const error = await failure(channel().openMedia(customerId, "779", null));

    expect(error).toMatch(/another host/);
    expect(media.calls[0]?.query.get("phone_number_id")).toBe(phoneNumberId);
    expect(media.paths()).toEqual(["GET /779", "GET https://lookaside.fbsbx.com/a"]);
  });

  it("does not fail a new signup for a late refusal, even when Meta gave the same token again", async () => {
    const { customerId, phoneNumberId, accountId } = await connected();
    let resigned = false;
    replaceMetaRoutes({
      ...signupRoutes(accountId, phoneNumberId),
      [`POST /${phoneNumberId}/messages`]: async () => {
        if (!resigned) {
          resigned = true;
          await channel().finishSignup(customerId, cloudApiFinish(accountId, phoneNumberId));
        }
        return metaError(190, "Error validating access token");
      },
    });

    await channel().sendText(customerId, { to: { phone: "+1" }, text: "x" });

    expect((await channel().connection(customerId))?.state).toBe("connected");
  });

  it("gives back the media host's refusal as Meta's, without failing the connection", async () => {
    const { customerId } = await connected();
    replaceMetaRoutes({
      "GET /780": () => json({ url: "https://lookaside.fbsbx.com/c", mime_type: "image/jpeg" }),
      "GET https://lookaside.fbsbx.com/c": () => new Response("gone", { status: 404 }),
    });

    const result = await channel().openMedia(customerId, "780", null);

    expect(result).toEqual({
      ok: false,
      reason: "metaRefused",
      metaError: { code: null, message: "Meta's media host answered 404" },
    });
    expect((await channel().connection(customerId))?.state).toBe("connected");
  });

  it("maps nothing when a signup throws after claiming the number", async () => {
    const customer = freshCustomer();
    meta = fakeMeta({
      ...signupRoutes(customer.accountId, customer.phoneNumberId),
      [`POST /${customer.accountId}/subscribed_apps`]: () => {
        throw new Error("network down");
      },
    });

    const error = await failure(
      channel().finishSignup(
        customer.customerId,
        cloudApiFinish(customer.accountId, customer.phoneNumberId),
      ),
    );

    expect(error).toMatch(/network down/);
    expect(await directoryOf(env).ownerOfNumber(customer.phoneNumberId)).toBeNull();
    expect(await channel().connection(customer.customerId)).toBeNull();
  });
});

/** When the connection's current signup began, as stored. */
function signupBeganAt(customerId: string) {
  return runInDurableObject(connectionOf(env, { product: "fake", customerId }), (_, state) => {
    const row = state.storage.sql
      .exec<{ signup_began_at: number }>("SELECT signup_began_at FROM connection")
      .toArray()[0];
    if (!row) {
      throw new Error("no connection");
    }
    return row.signup_began_at;
  });
}

describe("account events from before the connection's signup", () => {
  it("drops one timed in a second before the signup began, and keeps one in its second and a message of any age", async () => {
    const { customerId, accountId, phoneNumberId } = await connected();
    const began = Math.floor((await signupBeganAt(customerId)) / 1000);
    const earlier = began - 1;
    const message = textMessage("wamid.OLD", "hola");

    await postWebhook(
      webhookOf(
        {
          account: accountId,
          field: "account_update",
          value: {
            event: "PARTNER_REMOVED",
            disconnection_info: { reason: "ACCOUNT_DISCONNECTED", initiated_by: "USER" },
          },
          time: earlier,
        },
        {
          account: accountId,
          field: "message_template_status_update",
          value: { event: "APPROVED", message_template_id: "9", reason: "NONE" },
          time: earlier,
        },
        {
          account: accountId,
          field: "phone_number_quality_update",
          value: { current_limit: "TIER_10K" },
          time: began,
        },
        {
          ...numberChange(
            {
              product: "fake",
              customerId,
              phoneNumberId,
              businessAccountId: accountId,
            },
            "messages",
            { messages: [message] },
          ),
          time: earlier,
        },
      ),
    );

    expect(await channel().connection(customerId)).toEqual(
      expect.objectContaining({ state: "connected", messagingLimit: "TIER_10K" }),
    );
    expect(fakeProduct.deliveries[0]?.events).toEqual([
      { kind: "messagingLimit", limit: "TIER_10K", at: began * 1000 },
      expect.objectContaining({ kind: "message", whatsappId: "wamid.OLD" }),
    ]);
  });

  it("keeps the cutoff when a replacement signup fails, and moves it when one succeeds", async () => {
    const first = await connected();
    const stub = connectionOf(env, { product: "fake", customerId: first.customerId });
    await runInDurableObject(stub, (_, state) => {
      state.storage.sql.exec("UPDATE connection SET signup_began_at = 1000");
    });
    const other = { phoneNumberId: freshId(), accountId: freshId() };
    replaceMetaRoutes({
      ...signupRoutes(other.accountId, other.phoneNumberId),
      [`POST /${other.phoneNumberId}/register`]: () => metaError(133005, "PIN mismatch"),
    });

    const failed = await channel().finishSignup(
      first.customerId,
      cloudApiFinish(other.accountId, other.phoneNumberId),
    );
    const afterFailure = await signupBeganAt(first.customerId);
    // The clock stands still until Meta first answers, five seconds later.
    const began = Date.now();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(began);
    const routes = signupRoutes(other.accountId, other.phoneNumberId);
    replaceMetaRoutes({
      ...routes,
      "GET /oauth/access_token": () => {
        vi.setSystemTime(began + 5000);
        return routes["GET /oauth/access_token"]();
      },
    });
    const succeeded = await channel().finishSignup(
      first.customerId,
      cloudApiFinish(other.accountId, other.phoneNumberId),
    );
    vi.useRealTimers();

    expect([failed.ok, afterFailure, succeeded.ok]).toEqual([false, 1000, true]);
    expect(await signupBeganAt(first.customerId)).toBe(began);
  });

  it("drops the account events the outbox still holds for the connection a signup replaces", async () => {
    const first = await connected();
    const stub = connectionOf(env, { product: "fake", customerId: first.customerId });
    await runInDurableObject(stub, (_, state) => {
      state.storage.sql.exec(
        `INSERT INTO outbox (event, created_at, attempts, next_at)
         VALUES ('{"kind":"partnerRemoved","reason":null,"initiatedBy":"USER","at":9999999999999}', 0, 1, ?)`,
        Date.now() + 3_600_000,
      );
    });
    const other = { phoneNumberId: freshId(), accountId: freshId() };
    replaceMetaRoutes(signupRoutes(other.accountId, other.phoneNumberId));

    await channel().finishSignup(
      first.customerId,
      cloudApiFinish(other.accountId, other.phoneNumberId),
    );

    expect(
      await runInDurableObject(stub, (_, state) =>
        state.storage.sql.exec("SELECT id FROM outbox").toArray(),
      ),
    ).toEqual([]);
  });

  it("answers 200 without calling the product when every event was an earlier connection's", async () => {
    const { customerId, accountId } = await connected();
    fakeProduct.answers.set(customerId, { ok: false, reason: "busy" });

    const response = await postWebhook(
      webhookOf({
        account: accountId,
        field: "account_update",
        value: { event: "ACCOUNT_OFFBOARDED" },
        time: 1_000_000_000,
      }),
    );

    expect([response.status, fakeProduct.deliveries]).toEqual([200, []]);
  });
});

describe("a send whose outcome is unknown", () => {
  it("answers outcomeUnknown when Meta's answer never comes, cannot be read, or lacks the message's id", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { customerId, phoneNumberId } = await connected();
    const answers = [
      () => Promise.reject(new DOMException("The operation timed out.", "TimeoutError")),
      () => new Response("<html>Bad gateway</html>", { status: 502 }),
      () => json({ messaging_product: "whatsapp", messages: [] }),
    ];
    const results = [];
    for (const answer of answers) {
      replaceMetaRoutes({ [`POST /${phoneNumberId}/messages`]: answer });
      results.push(await channel().sendText(customerId, { to: { phone: "+1" }, text: "x" }));
    }

    expect(results).toEqual(Array(3).fill({ ok: false, reason: "outcomeUnknown" }));
    expect((await channel().connection(customerId))?.state).toBe("connected");
  });

  it("throws for a recipient the product got wrong, before calling Meta, rather than say the outcome is unknown", async () => {
    const { customerId } = await connected();
    replaceMetaRoutes({});

    // A product could send anything over RPC: here, no recipient at all.
    const nobody: Recipient = JSON.parse("null");
    const sent = await failure(channel().sendText(customerId, { to: nobody, text: "x" }));

    expect(sent).not.toBe("resolved");
    expect(meta?.calls).toEqual([]);
  });

  it("still gives back Meta's refusal as metaRefused", async () => {
    const { customerId, phoneNumberId } = await connected();
    replaceMetaRoutes({
      [`POST /${phoneNumberId}/messages`]: () => metaError(131047, "Re-engagement message", 500),
    });

    expect(
      await channel().sendTemplate(customerId, {
        to: { phone: "+1" },
        templateName: "hello",
        languageCode: "es",
      }),
    ).toEqual({
      ok: false,
      reason: "metaRefused",
      metaError: { code: 131047, message: "Re-engagement message" },
    });
  });
});

describe("a malformed signup finish", () => {
  it("answers invalidFinish, without asking Meta, for an empty code, a non-numeric id or no finish at all", async () => {
    meta = fakeMeta({});
    const finishes: unknown[] = [
      { mode: "cloudApi", code: "", businessAccountId: "1", phoneNumberId: "2" },
      { mode: "cloudApi", code: "x", businessAccountId: "abc", phoneNumberId: "2" },
      { mode: "coexistence", code: "x", businessAccountId: "1", phoneNumberId: "2x" },
      null,
    ];
    const results = [];
    for (const finish of finishes) {
      // oxlint-disable-next-line typescript/consistent-type-assertions -- a product's browser can send anything; the test sends what the type forbids.
      results.push(await channel().finishSignup("c", finish as SignupFinish));
    }

    expect(results).toEqual(Array(4).fill({ ok: false, reason: "invalidFinish" }));
    expect(meta.calls).toEqual([]);
  });
});

describe("the alarm at its boundaries", () => {
  const day = 24 * 60 * 60_000;

  afterEach(() => {
    vi.useRealTimers();
  });

  /** Runs the connection's alarm once with the clock stopped at `now`, and gives back its outbox and pending syncs. */
  function alarmOf(customerId: string, setUp: (sql: SqlStorage, now: number) => void) {
    const stub = connectionOf(env, { product: "fake", customerId });
    return runInDurableObject(stub, async (instance, state) => {
      const now = Date.now();
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(now);
      setUp(state.storage.sql, now);
      await instance.alarm();
      vi.useRealTimers();
      return {
        now,
        outbox: state.storage.sql
          .exec<{ event: string; attempts: number; next_at: number }>(
            "SELECT event, attempts, next_at FROM outbox ORDER BY id",
          )
          .toArray(),
        syncs: state.storage.sql
          .exec<{ sync_type: string }>("SELECT sync_type FROM pending_sync")
          .toArray(),
      };
    });
  }

  it("gives up an outbox event a millisecond past seven days, and keeps one at seven days for a retry in 30 seconds", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { customerId } = await connected();
    fakeProduct.answers.set(customerId, { ok: false, reason: "busy" });

    const { now, outbox } = await alarmOf(customerId, (sql, at) => {
      sql.exec(
        `INSERT INTO outbox (event, created_at, attempts, next_at) VALUES
           ('{"kind":"accountOffboarded"}', ?, 5, 0),
           ('{"kind":"accountReconnected"}', ?, 0, 0)`,
        at - 7 * day - 1,
        at - 7 * day,
      );
    });

    expect(outbox).toEqual([
      { event: '{"kind":"accountReconnected"}', attempts: 1, next_at: now + 30_000 },
    ]);
  });

  it("waits twice as long after each failure, and never more than an hour", async () => {
    const { customerId } = await connected();
    fakeProduct.answers.set(customerId, { ok: false, reason: "busy" });
    const waits = [];
    for (const attempts of [1, 6, 7, 30]) {
      const { now, outbox } = await alarmOf(customerId, (sql, at) => {
        sql.exec("DELETE FROM outbox");
        sql.exec(
          `INSERT INTO outbox (event, created_at, attempts, next_at) VALUES ('{"kind":"accountReconnected"}', ?, ?, 0)`,
          at,
          attempts,
        );
      });
      waits.push((outbox[0]?.next_at ?? 0) - now);
    }

    expect(waits).toEqual([60_000, 1_920_000, 3_600_000, 3_600_000]);
  });

  it("delivers an outbox event due this millisecond, and leaves one due the next", async () => {
    const { customerId } = await connected();

    const { outbox } = await alarmOf(customerId, (sql, at) => {
      sql.exec(
        `INSERT INTO outbox (event, created_at, attempts, next_at) VALUES
           ('{"kind":"accountOffboarded"}', ?, 1, ?),
           ('{"kind":"accountReconnected"}', ?, 1, ?)`,
        at,
        at,
        at,
        at + 1,
      );
    });

    expect(outbox.map((row) => row.event)).toEqual(['{"kind":"accountReconnected"}']);
    expect(fakeProduct.deliveries.map((delivery) => delivery.events)).toEqual([
      [{ kind: "accountOffboarded" }],
    ]);
  });

  it("asks again for a coexistence sync at 24 hours, and drops one a millisecond past them without asking Meta", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const customer = freshCustomer();
    meta = fakeMeta({
      ...signupRoutes(customer.accountId, customer.phoneNumberId),
      [`POST /${customer.phoneNumberId}/smb_app_data`]: () => json({}, 503),
    });
    await channel().finishSignup(customer.customerId, {
      mode: "coexistence",
      code: "the-code",
      businessAccountId: customer.accountId,
      phoneNumberId: customer.phoneNumberId,
    });
    const asked = replaceMetaRoutes({
      [`POST /${customer.phoneNumberId}/smb_app_data`]: () => json({ request_id: "r" }),
    });
    /** Both syncs pending again, for the connection as if made `age` ago. */
    const pendingSince = (age: number) => (sql: SqlStorage, at: number) => {
      sql.exec("UPDATE connection SET connected_at = ?", at - age);
      sql.exec("DELETE FROM pending_sync");
      sql.exec(
        `INSERT INTO pending_sync (sync_type, connected_at, attempts, next_at)
         VALUES ('history', ?, 1, 0), ('smb_app_state_sync', ?, 1, 0)`,
        at - age,
        at - age,
      );
    };

    const inside = await alarmOf(customer.customerId, pendingSince(day));
    const askedInside = asked.calls.length;
    const past = await alarmOf(customer.customerId, pendingSince(day + 1));

    expect([inside.syncs, askedInside]).toEqual([[], 2]);
    expect([past.syncs, asked.calls.length]).toEqual([[], 2]);
  });
});

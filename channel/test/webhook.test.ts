import { exports } from "cloudflare:workers";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fakeProduct } from "./fake-product.ts";
import { secretValues } from "./secrets.ts";
import {
  connectInDirectory,
  entryAt,
  entrySeconds,
  freshId,
  metaSignature,
  numberChange,
  postWebhook,
  textMessage,
  webhookOf,
} from "./meta.ts";

beforeEach(() => {
  fakeProduct.reset();
});

function deliveriesForCustomer(customerId: string) {
  return fakeProduct.deliveries.filter((delivery) => delivery.customerId === customerId);
}

describe("the webhook's handshake", () => {
  const handshake = (token: string) =>
    exports.default.fetch(
      `https://channel.test/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=${token}&hub.challenge=42`,
    );

  it("answers the challenge for the verify token, and refuses another", async () => {
    const right = await handshake(secretValues.WHATSAPP_VERIFY_TOKEN);
    const wrong = await handshake("another-token");

    expect([right.status, await right.text(), wrong.status]).toEqual([200, "42", 403]);
  });
});

describe("Meta's signature", () => {
  it("refuses a call that is unsigned, signed with another secret, or changed", async () => {
    const connection = await connectInDirectory();
    const payload = webhookOf(
      numberChange(connection, "messages", { messages: [textMessage("wamid.A", "hola")] }),
    );
    const body = JSON.stringify(payload);

    const [otherSecret, ofOriginal] = await Promise.all([
      metaSignature(body, "another-secret"),
      metaSignature(body),
    ]);
    const statuses = await Promise.all([
      postWebhook(body, null),
      postWebhook(body, otherSecret),
      postWebhook(`${body} `, ofOriginal),
    ]);

    expect(statuses.map((response) => response.status)).toEqual([401, 401, 401]);
    expect(fakeProduct.deliveries).toEqual([]);
  });

  it("drops a signed call that is not Meta's webhook with a 200", async () => {
    const response = await postWebhook({ object: "page", entry: [] });

    expect(response.status).toBe(200);
    expect(fakeProduct.deliveries).toEqual([]);
  });
});

describe("delivery", () => {
  it("hands a customer's message to its product, as the contract's event", async () => {
    const connection = await connectInDirectory();
    const message = { ...textMessage("wamid.A", "Hola, quería un turno"), from_user_id: "AR.111" };

    const response = await postWebhook(
      webhookOf(
        numberChange(connection, "messages", {
          contacts: [
            {
              wa_id: "5493514440000",
              user_id: "AR.111",
              profile: { name: "Laura", username: "laura" },
            },
          ],
          messages: [message],
        }),
      ),
    );

    expect(response.status).toBe(200);
    expect(deliveriesForCustomer(connection.customerId)).toEqual([
      {
        contractVersion: 1,
        customerId: connection.customerId,
        events: [
          {
            kind: "message",
            whatsappId: "wamid.A",
            from: { phone: "+5493514440000", userId: "AR.111", username: "laura" },
            profileName: "Laura",
            sentAt: 1_765_000_000_000,
            type: "text",
            text: "Hola, quería un turno",
            payload: JSON.stringify(message),
          },
        ],
      },
    ]);
  });

  it("groups a call's events by customer, in Meta's order, one delivery each", async () => {
    const [first, second] = [await connectInDirectory(), await connectInDirectory()];

    await postWebhook(
      webhookOf(
        numberChange(first, "messages", { messages: [textMessage("wamid.1", "uno")] }),
        numberChange(second, "messages", { messages: [textMessage("wamid.2", "dos")] }),
        numberChange(first, "messages", {
          messages: [textMessage("wamid.3", "tres"), textMessage("wamid.4", "cuatro")],
        }),
      ),
    );

    const ids = (customerId: string) =>
      deliveriesForCustomer(customerId).map((delivery) =>
        delivery.events.map((event) => ("whatsappId" in event ? event.whatsappId : event.kind)),
      );
    expect([ids(first.customerId), ids(second.customerId)]).toEqual([
      [["wamid.1", "wamid.3", "wamid.4"]],
      [["wamid.2"]],
    ]);
  });

  it("answers 500 when a product refuses or throws, and still delivers to the others", async () => {
    const [refusing, throwing, storing] = [
      await connectInDirectory(),
      await connectInDirectory(),
      await connectInDirectory(),
    ];
    fakeProduct.answers.set(refusing.customerId, { ok: false, reason: "noSuchOrganization" });
    fakeProduct.answers.set(throwing.customerId, "throw");
    const call = webhookOf(
      ...[refusing, throwing, storing].map((connection) =>
        numberChange(connection, "messages", {
          messages: [textMessage(`wamid.${freshId()}`, "hola")],
        }),
      ),
    );

    const response = await postWebhook(call);

    expect(response.status).toBe(500);
    expect(fakeProduct.deliveries.map((delivery) => delivery.customerId)).toEqual([
      storing.customerId,
    ]);
  });

  it("answers 500 for a product the Worker has no binding to", async () => {
    const connection = await connectInDirectory("unbound");

    const response = await postWebhook(
      webhookOf(
        numberChange(connection, "messages", { messages: [textMessage("wamid.A", "hola")] }),
      ),
    );

    expect(response.status).toBe(500);
  });

  it("drops what no connection has with a 200, and logs no content", async () => {
    const warn = vi.spyOn(console, "warn");
    const stranger = {
      product: "fake",
      customerId: "nobody",
      phoneNumberId: freshId(),
      businessAccountId: freshId(),
    };

    const response = await postWebhook(
      webhookOf(
        numberChange(stranger, "messages", {
          messages: [textMessage("wamid.A", "secreto médico")],
        }),
      ),
    );

    expect(response.status).toBe(200);
    expect(fakeProduct.deliveries).toEqual([]);
    expect(JSON.stringify(warn.mock.calls)).not.toContain("secreto");
    expect(warn.mock.calls).toContainEqual([expect.objectContaining({ changes: 1 })]);
    warn.mockRestore();
  });
});

describe("the delivery log", () => {
  it("logs each stored message and echo by kind and Meta's id, without content", async () => {
    const info = vi.spyOn(console, "log");
    const connection = await connectInDirectory();
    const echo = {
      from: "15550783881",
      to: "5493514440000",
      id: "wamid.Sent",
      timestamp: "1765000005",
      type: "text",
      text: { body: "turno confirmado" },
    };

    await postWebhook(
      webhookOf(
        numberChange(connection, "messages", { messages: [textMessage("wamid.In", "secreto")] }),
        numberChange(connection, "smb_message_echoes", { message_echoes: [echo] }),
      ),
    );

    expect(info.mock.calls).toContainEqual([
      expect.objectContaining({ kind: "message", whatsappId: "wamid.In" }),
    ]);
    expect(info.mock.calls).toContainEqual([
      expect.objectContaining({ kind: "echo", whatsappId: "wamid.Sent" }),
    ]);
    expect(JSON.stringify(info.mock.calls)).not.toMatch(/secreto|turno/);
    info.mockRestore();
  });

  it("logs nothing as stored when the product did not store it", async () => {
    const info = vi.spyOn(console, "log");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const connection = await connectInDirectory("unbound");

    await postWebhook(
      webhookOf(
        numberChange(connection, "messages", { messages: [textMessage("wamid.Lost", "hola")] }),
      ),
    );

    expect(JSON.stringify(info.mock.calls)).not.toContain("wamid.Lost");
    vi.restoreAllMocks();
  });
});

describe("rejected elements", () => {
  it("rejects an element that does not read, keyed by its field and JSON, and keeps its siblings", async () => {
    const connection = await connectInDirectory();
    const broken = { id: "wamid.B", timestamp: "soon", type: "text", from: "549351" };

    await postWebhook(
      webhookOf(
        numberChange(connection, "messages", {
          messages: [textMessage("wamid.A", "hola"), broken],
        }),
      ),
    );

    const [delivery] = deliveriesForCustomer(connection.customerId);
    expect(delivery?.events).toEqual([
      expect.objectContaining({ kind: "message", whatsappId: "wamid.A" }),
      {
        kind: "rejected",
        // sha256sum of the contract's `JSON.stringify([field, element])`, taken outside this code.
        key: "7d021c362a20d9a4a6c8045162df4ae231aac51a850992d35e92ea81e088e6be",
        field: "messages",
        element: JSON.stringify(broken),
        issues: ["timestamp"],
      },
    ]);
  });

  it("gives the same element delivered again the same key", async () => {
    const connection = await connectInDirectory();
    const call = webhookOf(numberChange(connection, "messages", { messages: [{ id: "wamid.X" }] }));

    await postWebhook(call);
    await postWebhook(call);

    const keys = deliveriesForCustomer(connection.customerId).map(
      (delivery) => delivery.events[0]?.kind === "rejected" && delivery.events[0].key,
    );
    expect(keys[0]).toMatch(/^[0-9a-f]{64}$/);
    expect(keys[1]).toBe(keys[0]);
  });

  it("hands over an event of a field the channel does not read yet, by its account", async () => {
    const connection = await connectInDirectory();
    const value = { event: "SOMETHING_NEW", detail: 1 };

    await postWebhook(webhookOf({ account: connection.businessAccountId, field: "calls", value }));

    expect(deliveriesForCustomer(connection.customerId)[0]?.events).toEqual([
      expect.objectContaining({
        kind: "rejected",
        field: "calls",
        element: JSON.stringify(value),
        issues: ["field"],
      }),
    ]);
  });
});

describe("statuses", () => {
  it("passes Meta's word, the recipient and a failure's errors", async () => {
    const connection = await connectInDirectory();

    await postWebhook(
      webhookOf(
        numberChange(connection, "messages", {
          statuses: [
            {
              id: "wamid.S",
              status: "delivered",
              timestamp: "1765000001",
              recipient_id: "5493514440000",
            },
            {
              id: "wamid.F",
              status: "failed",
              timestamp: 1765000002,
              recipient_user_id: "AR.222",
              errors: [{ code: 131047, title: "Re-engagement message" }],
            },
          ],
        }),
      ),
    );

    expect(deliveriesForCustomer(connection.customerId)[0]?.events).toEqual([
      {
        kind: "status",
        whatsappId: "wamid.S",
        status: "delivered",
        at: 1_765_000_001_000,
        recipient: { phone: "+5493514440000", userId: null, username: null },
        errors: [],
      },
      {
        kind: "status",
        whatsappId: "wamid.F",
        status: "failed",
        at: 1_765_000_002_000,
        recipient: { phone: null, userId: "AR.222", username: null },
        errors: [{ code: 131047, title: "Re-engagement message" }],
      },
    ]);
  });
});

describe("a user's edits and deletions", () => {
  it("reads an edit as the new content of the original, and a revoke as its deletion", async () => {
    const connection = await connectInDirectory();
    const edit = {
      from_user_id: "AR.111",
      id: "wamid.E",
      timestamp: "1765000003",
      type: "edit",
      edit: {
        original_message_id: "wamid.O",
        message: { context: { id: "M0" }, type: "image", image: { caption: "nueva", id: "1" } },
      },
    };
    const revoke = {
      from: "5493514440000",
      id: "wamid.R",
      timestamp: "1765000004",
      type: "revoke",
      revoke: { original_message_id: "wamid.O2" },
    };

    await postWebhook(
      webhookOf(numberChange(connection, "messages", { messages: [edit, revoke] })),
    );

    expect(deliveriesForCustomer(connection.customerId)[0]?.events).toEqual([
      {
        kind: "edit",
        whatsappId: "wamid.E",
        originalId: "wamid.O",
        user: { phone: null, userId: "AR.111", username: null },
        byBusiness: false,
        at: 1_765_000_003_000,
        type: "image",
        text: "nueva",
        payload: JSON.stringify(edit),
        repliesTo: "M0",
      },
      {
        kind: "revoke",
        whatsappId: "wamid.R",
        originalId: "wamid.O2",
        user: { phone: "+5493514440000", userId: null, username: null },
        byBusiness: false,
        at: 1_765_000_004_000,
      },
    ]);
  });

  it("rejects a message that names its sender by neither number nor id", async () => {
    const connection = await connectInDirectory();
    const anonymous = {
      id: "wamid.N",
      timestamp: "1765000000",
      type: "text",
      text: { body: "hola" },
    };

    await postWebhook(webhookOf(numberChange(connection, "messages", { messages: [anonymous] })));

    expect(deliveriesForCustomer(connection.customerId)[0]?.events).toEqual([
      expect.objectContaining({ kind: "rejected", issues: ["from"] }),
    ]);
  });
});

describe("coexistence's echoes", () => {
  it("reads what the business sent from the app, and its deletions", async () => {
    const connection = await connectInDirectory();
    const sent = {
      from: "15550783881",
      to: "5493514440000",
      to_user_id: "AR.111",
      id: "wamid.Echo",
      timestamp: "1765000005",
      type: "text",
      text: { body: "Te esperamos" },
    };
    const deleted = {
      ...sent,
      id: "wamid.Del",
      type: "revoke",
      revoke: { original_message_id: "wamid.Echo" },
    };

    await postWebhook(
      webhookOf(
        numberChange(connection, "smb_message_echoes", {
          contacts: [{ wa_id: "5493514440000", user_id: "AR.111", profile: { username: "laura" } }],
          message_echoes: [sent, deleted],
        }),
      ),
    );

    const user = { phone: "+5493514440000", userId: "AR.111", username: "laura" };
    expect(deliveriesForCustomer(connection.customerId)[0]?.events).toEqual([
      {
        kind: "echo",
        whatsappId: "wamid.Echo",
        to: user,
        sentAt: 1_765_000_005_000,
        type: "text",
        text: "Te esperamos",
        payload: JSON.stringify(sent),
      },
      {
        kind: "revoke",
        whatsappId: "wamid.Del",
        originalId: "wamid.Echo",
        user,
        byBusiness: true,
        at: 1_765_000_005_000,
      },
    ]);
  });
});

/** A history chunk's value, with `messages` in one thread with the user `5493514440000`. */
function historyValue(messages: unknown[], metadata = { phase: 0, chunk_order: 1, progress: 55 }) {
  return {
    history: [
      {
        metadata,
        threads: [
          { id: "5493514440000", context: { wa_id: "5493514440000", user_id: "AR.111" }, messages },
        ],
      },
    ],
  };
}

describe("coexistence's history", () => {
  it("reads a chunk's threads, who sent each message, and a media placeholder", async () => {
    const connection = await connectInDirectory();
    const fromBusiness = {
      from: "15550783881",
      id: "wamid.H1",
      timestamp: "1739230955",
      type: "text",
      text: { body: "Su turno es mañana" },
      history_context: { status: "READ" },
    };
    const placeholder = {
      from: "5493514440000",
      from_user_id: "AR.111",
      id: "wamid.H2",
      timestamp: "1739230970",
      type: "media_placeholder",
      history_context: { status: "PLAYED" },
    };

    await postWebhook(
      webhookOf(numberChange(connection, "history", historyValue([fromBusiness, placeholder]))),
    );

    expect(deliveriesForCustomer(connection.customerId)[0]?.events).toEqual([
      {
        kind: "history",
        phase: 0,
        chunkOrder: 1,
        progress: 55,
        threads: [
          {
            user: { phone: "+5493514440000", userId: "AR.111", username: null },
            messages: [
              {
                whatsappId: "wamid.H1",
                fromBusiness: true,
                sentAt: 1_739_230_955_000,
                status: "READ",
                type: "text",
                text: "Su turno es mañana",
                payload: JSON.stringify(fromBusiness),
              },
              {
                whatsappId: "wamid.H2",
                fromBusiness: false,
                sentAt: 1_739_230_970_000,
                status: "PLAYED",
                type: "media_placeholder",
                text: null,
                payload: JSON.stringify(placeholder),
              },
            ],
          },
        ],
      },
    ]);
  });

  it("rejects a history message that does not read, and keeps the rest of the chunk", async () => {
    const connection = await connectInDirectory();
    const broken = { id: "wamid.H3", type: "text" };

    await postWebhook(
      webhookOf(
        numberChange(
          connection,
          "history",
          historyValue([
            broken,
            { ...textMessage("wamid.H4", "hola"), history_context: { status: "READ" } },
          ]),
        ),
      ),
    );

    const events = deliveriesForCustomer(connection.customerId)[0]?.events ?? [];
    expect(events.map((event) => event.kind)).toEqual(["history", "rejected"]);
    expect(
      events[0]?.kind === "history" && events[0].threads[0]?.messages.map((m) => m.whatsappId),
    ).toEqual(["wamid.H4"]);
  });

  it("reads the business declining to share its history", async () => {
    const connection = await connectInDirectory();
    const declined = {
      errors: [
        {
          code: 2_593_109,
          title: "History sync is turned off by the business from the WhatsApp Business App",
        },
      ],
    };

    await postWebhook(webhookOf(numberChange(connection, "history", { history: [declined] })));

    expect(deliveriesForCustomer(connection.customerId)[0]?.events).toEqual([
      { kind: "historyDeclined" },
    ]);
  });

  it("reads history media, which comes later as messages in the history field", async () => {
    const connection = await connectInDirectory();
    const media = {
      from: "5493514440000",
      from_user_id: "AR.111",
      id: "wamid.H2",
      timestamp: "1738796547",
      type: "image",
      image: { caption: "radiografía", mime_type: "image/jpeg", id: "24230790383178626" },
    };

    await postWebhook(webhookOf(numberChange(connection, "history", { messages: [media] })));

    expect(deliveriesForCustomer(connection.customerId)[0]?.events).toEqual([
      {
        kind: "historyMedia",
        whatsappId: "wamid.H2",
        user: { phone: "+5493514440000", userId: "AR.111", username: null },
        fromBusiness: false,
        sentAt: 1_738_796_547_000,
        type: "image",
        text: "radiografía",
        payload: JSON.stringify(media),
      },
    ]);
  });

  it("delivers one chunk of 5,000 messages synchronously, within RPC's limits", async () => {
    const connection = await connectInDirectory();
    const words = "Hola, quería confirmar el turno del martes a las diez. ".repeat(4);
    const messages = Array.from({ length: 5000 }, (_, index) => ({
      from: index % 2 === 0 ? "5493514440000" : "15550783881",
      ...(index % 2 === 0 && { from_user_id: "AR.111" }),
      id: `wamid.HBgNNTQ5MzUxNDQ0MDAwMBUCABIYFjNFQjBDMEE${String(index).padStart(6, "0")}`,
      timestamp: String(1_739_230_955 + index),
      type: "text",
      text: { body: `${words}${index}` },
      history_context: { status: "READ" },
    }));
    const call = webhookOf(numberChange(connection, "history", historyValue(messages)));

    const started = performance.now();
    const response = await postWebhook(call);
    const elapsed = performance.now() - started;

    const [delivery] = deliveriesForCustomer(connection.customerId);
    const chunk = delivery?.events[0];
    expect(response.status).toBe(200);
    expect(chunk?.kind === "history" && chunk.threads[0]?.messages.length).toBe(5000);
    // The size and time of a large chunk, read in the test output (channel/README.md).
    // oxlint-disable-next-line no-console -- a measurement, not a log of the channel's.
    console.log({
      test: "history chunk",
      messages: 5000,
      webhookBytes: JSON.stringify(call).length,
      deliveryBytes: JSON.stringify(delivery).length,
      elapsedMs: Math.round(elapsed),
    });
  });
});

describe("coexistence's contacts", () => {
  it("reads contacts added and removed in the WhatsApp Business app", async () => {
    const connection = await connectInDirectory();

    await postWebhook(
      webhookOf(
        numberChange(connection, "smb_app_state_sync", {
          state_sync: [
            {
              type: "contact",
              contact: {
                full_name: "Pablo Morales",
                first_name: "Pablo",
                phone_number: "16505551234",
                user_id: "US.1",
              },
              action: "add",
              metadata: { timestamp: "1739321024" },
            },
            {
              type: "contact",
              contact: { phone_number: "16505551235" },
              action: "remove",
              metadata: { timestamp: "1739321025" },
            },
          ],
        }),
      ),
    );

    expect(deliveriesForCustomer(connection.customerId)[0]?.events).toEqual([
      {
        kind: "contact",
        action: "add",
        user: { phone: "+16505551234", userId: "US.1", username: null },
        fullName: "Pablo Morales",
        firstName: "Pablo",
        at: 1_739_321_024_000,
      },
      {
        kind: "contact",
        action: "remove",
        user: { phone: "+16505551235", userId: null, username: null },
        fullName: null,
        firstName: null,
        at: 1_739_321_025_000,
      },
    ]);
  });
});

describe("the account's news", () => {
  it("reads a partner's removal by the account it names, and coexistence's offboarding and return", async () => {
    const connection = await connectInDirectory();

    await postWebhook({
      object: "whatsapp_business_account",
      entry: [
        {
          id: freshId(),
          time: entrySeconds,
          changes: [
            {
              field: "account_update",
              value: {
                event: "PARTNER_REMOVED",
                waba_info: { waba_id: connection.businessAccountId, owner_business_id: "1" },
                disconnection_info: { reason: "PRIMARY_INACTIVITY", initiated_by: "SYSTEM" },
              },
            },
          ],
        },
        {
          id: connection.businessAccountId,
          time: entrySeconds,
          changes: [
            { field: "account_update", value: { event: "ACCOUNT_OFFBOARDED" } },
            { field: "account_update", value: { event: "ACCOUNT_RECONNECTED" } },
          ],
        },
      ],
    });

    expect(deliveriesForCustomer(connection.customerId)[0]?.events).toEqual([
      {
        kind: "partnerRemoved",
        reason: "PRIMARY_INACTIVITY",
        initiatedBy: "SYSTEM",
        at: entryAt,
      },
      { kind: "accountOffboarded", at: entryAt },
      { kind: "accountReconnected", at: entryAt },
    ]);
  });

  it("reads restrictions, bans and limits, and hands over an event it does not read", async () => {
    const connection = await connectInDirectory();
    const account = connection.businessAccountId;
    const unknown = { event: "VERIFIED_ACCOUNT" };

    await postWebhook(
      webhookOf(
        {
          account,
          field: "account_update",
          value: {
            event: "ACCOUNT_RESTRICTION",
            restriction_info: [
              { restriction_type: "RESTRICTED_BIZ_INITIATED_MESSAGING", expiration: 1765100000 },
            ],
          },
        },
        {
          account,
          field: "account_update",
          value: { event: "DISABLED_UPDATE", ban_info: { waba_ban_state: "DISABLE" } },
        },
        { account, field: "phone_number_quality_update", value: { current_limit: "TIER_1K" } },
        { account, field: "account_update", value: unknown },
      ),
    );

    expect(deliveriesForCustomer(connection.customerId)[0]?.events).toEqual([
      { kind: "restricted", until: 1_765_100_000_000, at: entryAt },
      { kind: "otherRestrictions", restrictions: [], at: entryAt },
      { kind: "disabled", at: entryAt },
      { kind: "messagingLimit", limit: "TIER_1K", at: entryAt },
      expect.objectContaining({
        kind: "rejected",
        field: "account_update",
        element: JSON.stringify(unknown),
      }),
    ]);
  });

  it("keeps a template's id as Meta's digits, past JavaScript's safe integers", async () => {
    const connection = await connectInDirectory();
    const account = connection.businessAccountId;
    const body = `{"object":"whatsapp_business_account","entry":[{"id":"${account}","time":${entrySeconds},"changes":[
      {"field":"message_template_status_update","value":{"event":"REJECTED","message_template_id":12345678901234567890,"reason":"NONE"}},
      {"field":"template_category_update","value":{"message_template_id":12345678901234567891,"new_category":"UTILITY","correct_category":"MARKETING"}}]}]}`;

    await postWebhook(body);

    expect(deliveriesForCustomer(connection.customerId)[0]?.events).toEqual([
      {
        kind: "templateStatus",
        metaId: "12345678901234567890",
        event: "REJECTED",
        reason: null,
        at: entryAt,
      },
      {
        kind: "templateCategory",
        metaId: "12345678901234567891",
        previousCategory: null,
        category: "MARKETING",
        at: entryAt,
      },
    ]);
  });
});

describe("edge cases", () => {
  it("answers 405 to a method other than GET and POST", async () => {
    const put = await exports.default.fetch(
      new Request("https://channel.test/whatsapp/webhook", { method: "PUT" }),
    );

    expect(put.status).toBe(405);
  });

  it("rejects a timestamp that is not Unix seconds, and an edit, revoke or text without its object", async () => {
    const connection = await connectInDirectory();
    const elements = [
      { ...textMessage("wamid.1", "hola"), timestamp: null },
      { ...textMessage("wamid.2", "hola"), timestamp: "" },
      { from: "549351", id: "wamid.3", timestamp: "1765000000", type: "edit" },
      { from: "549351", id: "wamid.4", timestamp: "1765000000", type: "revoke" },
      { from: "549351", id: "wamid.5", timestamp: "1765000000", type: "text" },
    ];

    await postWebhook(webhookOf(numberChange(connection, "messages", { messages: elements })));

    const events = deliveriesForCustomer(connection.customerId)[0]?.events ?? [];
    expect(events.map((event) => event.kind === "rejected" && event.issues)).toEqual([
      ["timestamp"],
      ["timestamp"],
      ["edit"],
      ["revoke"],
      ["text"],
    ]);
  });

  it("rejects a list that is not a list and Meta's errors about the number, beside an entry without changes", async () => {
    const connection = await connectInDirectory();
    const error = { code: 131060, title: "This message is currently unavailable." };

    await postWebhook({
      object: "whatsapp_business_account",
      entry: [
        { id: connection.businessAccountId },
        {
          id: connection.businessAccountId,
          changes: [
            numberChange(connection, "messages", { messages: { not: "a list" }, errors: [error] }),
          ].map(({ field, value }) => ({ field, value })),
        },
      ],
    });

    const events = deliveriesForCustomer(connection.customerId)[0]?.events ?? [];
    expect(events.map((event) => event.kind === "rejected" && event.issues)).toEqual([
      ["messages"],
      ["errors"],
    ]);
  });

  it("reads a field named like a property of every object as one it does not read", async () => {
    const connection = await connectInDirectory();
    const body = `{"object":"whatsapp_business_account","entry":[{"id":"${connection.businessAccountId}","changes":[{"field":"__proto__","value":{"a":1}},{"field":"constructor","value":{"b":2}}]}]}`;

    const response = await postWebhook(body);

    expect(response.status).toBe(200);
    expect(
      deliveriesForCustomer(connection.customerId)[0]?.events.map(
        (event) => event.kind === "rejected" && event.field,
      ),
    ).toEqual(["__proto__", "constructor"]);
  });

  it("names a status's recipient as the contacts block does", async () => {
    const connection = await connectInDirectory();

    await postWebhook(
      webhookOf(
        numberChange(connection, "messages", {
          contacts: [{ wa_id: "5493514440000", user_id: "AR.111", profile: { username: "laura" } }],
          statuses: [
            { id: "wamid.S", status: "read", timestamp: "1765000001", recipient_user_id: "AR.111" },
          ],
        }),
      ),
    );

    const [status] = deliveriesForCustomer(connection.customerId)[0]?.events ?? [];
    expect(status?.kind === "status" && status.recipient).toEqual({
      phone: "+5493514440000",
      userId: "AR.111",
      username: "laura",
    });
  });

  it("lifts a restriction when Meta lists none of its kind, and lists those of other kinds", async () => {
    const connection = await connectInDirectory();
    const account = connection.businessAccountId;
    const otherKind = {
      event: "ACCOUNT_RESTRICTION",
      restriction_info: [
        { restriction_type: "RESTRICTED_CUSTOMER_INITIATED_MESSAGING", expiration: 1 },
      ],
    };

    await postWebhook(
      webhookOf(
        {
          account,
          field: "account_update",
          value: { event: "ACCOUNT_RESTRICTION", restriction_info: [] },
        },
        { account, field: "account_update", value: otherKind },
        {
          account,
          field: "account_update",
          value: { event: "DISABLED_UPDATE", ban_info: { waba_ban_state: "REINSTATE" } },
        },
        {
          account,
          field: "message_template_status_update",
          value: { event: "REJECTED", message_template_id: "7", reason: "INVALID_FORMAT" },
        },
        {
          account,
          field: "phone_number_quality_update",
          value: { event: "UPGRADE", max_daily_conversations_per_business: 10000 },
        },
        {
          account,
          field: "phone_number_quality_update",
          value: { event: "THROUGHPUT_UPGRADE", current_limit: "TIER_10K" },
        },
      ),
    );

    expect(deliveriesForCustomer(connection.customerId)[0]?.events).toEqual([
      { kind: "unrestricted", at: entryAt },
      { kind: "otherRestrictions", restrictions: [], at: entryAt },
      { kind: "unrestricted", at: entryAt },
      {
        kind: "otherRestrictions",
        restrictions: [{ type: "RESTRICTED_CUSTOMER_INITIATED_MESSAGING", until: 1000 }],
        at: entryAt,
      },
      { kind: "reinstated", at: entryAt },
      {
        kind: "templateStatus",
        metaId: "7",
        event: "REJECTED",
        reason: "INVALID_FORMAT",
        at: entryAt,
      },
      { kind: "messagingLimit", limit: "10000", at: entryAt },
      expect.objectContaining({ kind: "rejected", field: "phone_number_quality_update" }),
    ]);
  });

  it("reads history media the business sent, which comes as an echo in the history field", async () => {
    const connection = await connectInDirectory();
    const echo = {
      from: "15550783881",
      to_user_id: "AR.111",
      id: "wamid.HB",
      timestamp: "1738796547",
      type: "image",
      image: { mime_type: "image/jpeg", id: "1" },
    };

    await postWebhook(webhookOf(numberChange(connection, "history", { message_echoes: [echo] })));

    expect(deliveriesForCustomer(connection.customerId)[0]?.events).toEqual([
      expect.objectContaining({
        kind: "historyMedia",
        fromBusiness: true,
        user: { phone: null, userId: "AR.111", username: null },
      }),
    ]);
  });

  it("hands over a history error that is not a refusal to share it", async () => {
    const connection = await connectInDirectory();

    await postWebhook(
      webhookOf(numberChange(connection, "history", { history: [{ errors: [{ code: 1 }] }] })),
    );

    expect(deliveriesForCustomer(connection.customerId)[0]?.events).toEqual([
      expect.objectContaining({ kind: "rejected", issues: ["errors"] }),
    ]);
  });

  it("logs no word of a product's refusal, which could quote content", async () => {
    const error = vi.spyOn(console, "error");
    const connection = await connectInDirectory();
    fakeProduct.answers.set(connection.customerId, {
      ok: false,
      reason: "no pude guardar: me duele la muela",
    });

    await postWebhook(
      webhookOf(
        numberChange(connection, "messages", { messages: [textMessage("wamid.A", "hola")] }),
      ),
    );

    expect(JSON.stringify(error.mock.calls)).not.toContain("muela");
    error.mockRestore();
  });
});

describe("edge cases, second round", () => {
  it("rejects a timestamp past safe milliseconds, a history text without its text, and an edit without its new content", async () => {
    const connection = await connectInDirectory();
    const edit = {
      from: "5493514440000",
      id: "wamid.E",
      timestamp: "1765000000",
      type: "edit",
      edit: { original_message_id: "wamid.O", message: { type: "text" } },
    };

    await postWebhook(
      webhookOf(
        numberChange(connection, "messages", {
          messages: [{ ...textMessage("wamid.1", "hola"), timestamp: "9".repeat(30) }, edit],
        }),
        numberChange(
          connection,
          "history",
          historyValue([{ from: "5493514440000", id: "wamid.H", timestamp: "1", type: "text" }]),
        ),
      ),
    );

    const events = deliveriesForCustomer(connection.customerId)[0]?.events ?? [];
    expect(events.map((event) => (event.kind === "rejected" ? event.issues : event.kind))).toEqual([
      ["timestamp"],
      ["edit.message"],
      "history",
      ["text"],
    ]);
  });

  it("rejects a contact that does not read", async () => {
    const connection = await connectInDirectory();

    await postWebhook(
      webhookOf(
        numberChange(connection, "messages", {
          contacts: [{ wa_id: 5493514440000 }],
          messages: [textMessage("wamid.1", "hola")],
        }),
      ),
    );

    const events = deliveriesForCustomer(connection.customerId)[0]?.events ?? [];
    expect(events.map((event) => event.kind)).toEqual(["rejected", "message"]);
  });

  it("reads history media under messages that names its recipient as the business's", async () => {
    const connection = await connectInDirectory();
    const sent = {
      from: "15550783881",
      to: "5493514440000",
      id: "wamid.HB",
      timestamp: "1738796547",
      type: "image",
      image: { id: "1" },
    };

    await postWebhook(webhookOf(numberChange(connection, "history", { messages: [sent] })));

    expect(deliveriesForCustomer(connection.customerId)[0]?.events).toEqual([
      expect.objectContaining({
        kind: "historyMedia",
        fromBusiness: true,
        user: { phone: "+5493514440000", userId: null, username: null },
      }),
    ]);
  });

  it("keeps a restriction it reads beside one of another kind, which it lists apart", async () => {
    const connection = await connectInDirectory();
    const value = {
      event: "ACCOUNT_RESTRICTION",
      restriction_info: [
        { restriction_type: "RESTRICTED_BIZ_INITIATED_MESSAGING", expiration: 1765100000 },
        { restriction_type: "RESTRICTED_ADD_PHONE_NUMBER_ACTION", expiration: 1765100000 },
      ],
    };

    await postWebhook(
      webhookOf({ account: connection.businessAccountId, field: "account_update", value }),
    );

    expect(deliveriesForCustomer(connection.customerId)[0]?.events).toEqual([
      { kind: "restricted", until: 1_765_100_000_000, at: entryAt },
      {
        kind: "otherRestrictions",
        restrictions: [{ type: "RESTRICTED_ADD_PHONE_NUMBER_ACTION", until: 1_765_100_000_000 }],
        at: entryAt,
      },
    ]);
  });
});

describe("edge cases, third round", () => {
  it("delivers a change of many thousands of rejected elements", async () => {
    const connection = await connectInDirectory();
    const broken = Array.from({ length: 150_000 }, (_, index) => ({ id: `wamid.${index}` }));

    const response = await postWebhook(
      webhookOf(numberChange(connection, "messages", { messages: broken })),
    );

    expect(response.status).toBe(200);
    expect(deliveriesForCustomer(connection.customerId)[0]?.events).toHaveLength(150_000);
  }, 60_000);

  it("reads a restriction list longer than a call's arguments", async () => {
    const connection = await connectInDirectory();
    const restriction_info = Array.from({ length: 200_000 }, (_, index) => ({
      restriction_type: "RESTRICTED_BIZ_INITIATED_MESSAGING",
      expiration: 1765000000 + index,
    }));

    const response = await postWebhook(
      webhookOf({
        account: connection.businessAccountId,
        field: "account_update",
        value: { event: "ACCOUNT_RESTRICTION", restriction_info },
      }),
    );

    expect(response.status).toBe(200);
    expect(deliveriesForCustomer(connection.customerId)[0]?.events).toEqual([
      { kind: "restricted", until: 1_765_199_999_000, at: entryAt },
      { kind: "otherRestrictions", restrictions: [], at: entryAt },
    ]);
  }, 60_000);

  it("drops a body nested far deeper than Meta's without failing", async () => {
    const connection = await connectInDirectory();
    const deep = "[".repeat(200_000) + "]".repeat(200_000);
    const body = JSON.stringify(
      webhookOf(
        numberChange(connection, "messages", { messages: [textMessage("wamid.D", "hola")] }),
      ),
    ).replace('"hola"', deep);

    const response = await postWebhook(body);

    expect(response.status).toBe(200);
    expect(deliveriesForCustomer(connection.customerId)).toEqual([]);
  });

  it("rejects an edit nested in an edit, and a fractional timestamp", async () => {
    const connection = await connectInDirectory();
    const nested = {
      from: "5493514440000",
      id: "wamid.E",
      timestamp: "1765000000",
      type: "edit",
      edit: {
        original_message_id: "wamid.O",
        message: {
          type: "edit",
          edit: { original_message_id: "x", message: { type: "text", text: { body: "hola" } } },
        },
      },
    };

    await postWebhook(
      webhookOf(
        numberChange(connection, "messages", {
          messages: [nested, { ...textMessage("wamid.F", "hola"), timestamp: 1.5 }],
        }),
      ),
    );

    const events = deliveriesForCustomer(connection.customerId)[0]?.events ?? [];
    expect(events.map((event) => event.kind === "rejected" && event.issues)).toEqual([
      ["edit.message"],
      ["timestamp"],
    ]);
  });
});

describe("event times", () => {
  it("times an account event by its entry, and one whose entry has no time by the call", async () => {
    const connection = await connectInDirectory();
    const account = connection.businessAccountId;
    const timed = webhookOf({
      account,
      field: "account_update",
      value: { event: "ACCOUNT_OFFBOARDED" },
      time: 1_765_000_123,
    });
    const untimed = {
      object: "whatsapp_business_account",
      entry: [
        {
          id: account,
          changes: [{ field: "account_update", value: { event: "ACCOUNT_RECONNECTED" } }],
        },
      ],
    };

    await postWebhook(timed);
    const before = Date.now();
    await postWebhook(untimed);
    const after = Date.now();

    const [first, second] = deliveriesForCustomer(connection.customerId).map(
      (delivery) => delivery.events[0],
    );
    expect(first).toEqual({ kind: "accountOffboarded", at: 1_765_000_123_000 });
    expect(second?.kind).toBe("accountReconnected");
    const at = second && "at" in second ? second.at : undefined;
    expect(at).toBeGreaterThanOrEqual(before);
    expect(at).toBeLessThanOrEqual(after);
  });

  it("hands over unread an account event whose entry's time does not read, and still reads a message beside it", async () => {
    const connection = await connectInDirectory();
    const value = { event: "ACCOUNT_OFFBOARDED" };

    await postWebhook(
      webhookOf(
        {
          account: connection.businessAccountId,
          field: "account_update",
          value,
          time: "soon",
        },
        {
          ...numberChange(connection, "messages", { messages: [textMessage("wamid.T", "hola")] }),
          time: "soon",
        },
      ),
    );

    expect(deliveriesForCustomer(connection.customerId)[0]?.events).toEqual([
      expect.objectContaining({
        kind: "rejected",
        element: JSON.stringify(value),
        issues: ["time"],
      }),
      expect.objectContaining({ kind: "message", whatsappId: "wamid.T" }),
    ]);
  });

  it("lists another kind of restriction with no end as until Meta lifts it", async () => {
    const connection = await connectInDirectory();

    await postWebhook(
      webhookOf({
        account: connection.businessAccountId,
        field: "account_update",
        value: {
          event: "ACCOUNT_RESTRICTION",
          restriction_info: [{ restriction_type: "RESTRICTED_ADD_PHONE_NUMBER_ACTION" }],
        },
      }),
    );

    expect(deliveriesForCustomer(connection.customerId)[0]?.events).toEqual([
      { kind: "unrestricted", at: entryAt },
      {
        kind: "otherRestrictions",
        restrictions: [{ type: "RESTRICTED_ADD_PHONE_NUMBER_ACTION", until: null }],
        at: entryAt,
      },
    ]);
  });
});

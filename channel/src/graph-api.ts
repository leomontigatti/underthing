import type {
  MetaError,
  MetaRefusal,
  OutcomeUnknown,
  Recipient,
  TemplateDraft,
  TemplateMessage,
  WhatsappUser,
} from "@underthing/contract";
import * as z from "zod";

import { errorClass, log } from "./log.ts";

// Meta's Graph API, the one small adapter over the WhatsApp Cloud API and
// Embedded Signup's calls (ported from mirana's `graph-api.ts`). Every call
// takes the token it is made with; the token goes to Meta's own hosts only,
// and no result, error or log line carries it. Each call gives up after 15
// seconds; a media's bytes after 5 minutes. The tests fake Meta at `fetch`.

export const graphApiVersion = "v26.0";
const graph = `https://graph.facebook.com/${graphApiVersion}`;

export type Answer<T = unknown> = { ok: true; body: T } | MetaRefusal;

/** Meta's codes for a token it no longer accepts: expired or invalidated (190), or a user who blocked the app (0). */
const refusedTokenCodes = new Set([0, 190]);

/** Whether Meta refused the token itself, not the call. */
export function refusesToken(error: MetaError) {
  return refusedTokenCodes.has(error.code ?? -1);
}

const callDeadlineMs = 15_000;
/** A media's body streams at the product's pace, so its download may take longer. */
const mediaDeadlineMs = 5 * 60_000;

// Meta's answers, read leniently: a field Meta leaves out or sends in another
// shape reads as `null`, and each caller throws only for what it cannot do without.
const text = z.string().nullable().catch(null);
const errorAnswer = z.object({
  error: z
    .object({ message: text, code: z.number().nullable().catch(null) })
    .nullable()
    .catch(null),
});
/** A list's first item read as `entry`; `null` when it is not a list, is empty, or its first item does not read. */
const firstOf = <T extends z.ZodType>(entry: T) =>
  z.preprocess((list) => {
    if (!Array.isArray(list)) {
      return null;
    }
    const items: unknown[] = list;
    return items[0];
  }, entry.nullable().catch(null));
const sendAnswer = z.object({
  contacts: firstOf(z.object({ wa_id: text, user_id: text })),
  messages: firstOf(z.object({ id: text })),
});
const mediaAnswer = z.object({ url: text, mime_type: text });
const tokenAnswer = z.object({ access_token: text });
const debugTokenAnswer = z.object({
  data: z.object({ user_id: text }).nullable().catch(null),
});
const templateAnswer = z.object({ id: text, status: text, rejected_reason: text });
const templateListAnswer = z.object({
  data: z
    .array(z.object({ name: text }).nullable().catch(null))
    .nullable()
    .catch(null),
  paging: z.object({ next: z.unknown() }).nullable().catch(null),
});
const phoneNumbersAnswer = z.object({
  data: z
    .array(
      z
        .object({
          id: text,
          display_phone_number: text,
          is_on_biz_app: z.boolean().nullable().catch(null),
        })
        .nullable()
        .catch(null),
    )
    .nullish(),
});
const phoneNumberAnswer = z.object({ whatsapp_business_manager_messaging_limit: text });

function asFields(body: unknown): object {
  return typeof body === "object" && body !== null && !Array.isArray(body) ? body : {};
}

function fieldsOf<T>(schema: z.ZodType<T>, body: unknown): T {
  return schema.parse(asFields(body));
}

/** Meta's answer to `response`; throws when it is neither an answer nor Meta's error. */
async function answerOf(response: Response): Promise<Answer> {
  const body: unknown = await response.json().catch(() => null);
  if (response.ok) {
    return { ok: true, body: body ?? {} };
  }
  const { error } = fieldsOf(errorAnswer, body);
  if (typeof error?.message !== "string") {
    throw new Error(`The Graph API answered ${response.status} without an error`);
  }
  return {
    ok: false,
    reason: "metaRefused",
    metaError: { code: error.code, message: error.message },
  };
}

async function call(
  path: string,
  token: string,
  init: { method?: string; body?: unknown; json?: string; query?: Record<string, string> } = {},
): Promise<Answer> {
  const query = init.query ? `?${new URLSearchParams(init.query).toString()}` : "";
  const json = init.json ?? (init.body === undefined ? undefined : JSON.stringify(init.body));
  const response = await fetch(`${graph}/${path}${query}`, {
    method: init.method ?? "GET",
    headers: {
      authorization: `Bearer ${token}`,
      ...(json !== undefined && { "content-type": "application/json" }),
    },
    ...(json !== undefined && { body: json }),
    signal: AbortSignal.timeout(callDeadlineMs),
    // A redirect could carry the token off Meta's host.
    redirect: "manual",
  });
  return answerOf(response);
}

const id = (value: string) => encodeURIComponent(value);

/** Meta's link to a list's next page; the token goes only to the Graph API's own host. */
function nextPage(next: unknown): string | undefined {
  if (typeof next !== "string") {
    return undefined;
  }
  if (new URL(next).origin !== "https://graph.facebook.com") {
    throw new Error("The Graph API linked a next page on another host");
  }
  return next;
}

/** Meta's link to a media's bytes; the token goes only to Meta's own hosts. */
function mediaUrl(url: string) {
  const { protocol, hostname } = new URL(url);
  const metaHost = [".fbsbx.com", ".facebook.com", ".whatsapp.net"].some((domain) =>
    hostname.endsWith(domain),
  );
  if (protocol !== "https:" || !metaHost) {
    throw new Error("The Graph API linked a media on another host");
  }
  return url;
}

/** How many redirects the media host may answer with, each to Meta's own host. */
const mediaRedirects = 3;

/** The media host's answer, following a redirect only to Meta's own hosts, so the token stays there. */
async function fromMediaHost(url: string, token: string, range: string | null): Promise<Response> {
  const deadline = AbortSignal.timeout(mediaDeadlineMs);
  let next = url;
  for (let hop = 0; hop <= mediaRedirects; hop++) {
    const response = await fetch(mediaUrl(next), {
      headers: { authorization: `Bearer ${token}`, ...(range && { range }) },
      signal: deadline,
      redirect: "manual",
    });
    const location = response.headers.get("location");
    if (response.status < 300 || response.status >= 400 || !location) {
      return response;
    }
    await response.body?.cancel();
    next = new URL(location, next).toString();
  }
  throw new Error("Meta's media host redirected too many times");
}

function componentsToCreate({ body, examples, buttons }: TemplateDraft) {
  return [
    {
      type: "BODY",
      text: body,
      // Meta refuses an example for a body with no variables.
      ...(examples.length > 0 && {
        example: {
          body_text_named_params: examples.map(({ name, example }) => ({
            param_name: name,
            example,
          })),
        },
      }),
    },
    ...(buttons.length > 0
      ? [
          {
            type: "BUTTONS",
            buttons: buttons.map((label) => ({ type: "QUICK_REPLY", text: label })),
          },
        ]
      : []),
  ];
}

function componentsToSend({ parameters = [], buttonPayloads = [] }: TemplateMessage) {
  return [
    ...(parameters.length > 0
      ? [
          {
            type: "body",
            parameters: parameters.map(({ name, value }) => ({
              type: "text",
              parameter_name: name,
              text: value,
            })),
          },
        ]
      : []),
    ...buttonPayloads.map(({ index, payload }) => ({
      type: "button",
      sub_type: "quick_reply",
      index,
      parameters: [{ type: "payload", payload }],
    })),
  ];
}

/** Whom `/messages` sends to: a number in digits (`to`), or a business-scoped user id (`recipient`). */
function addressOf(to: Recipient) {
  return "phone" in to ? { to: to.phone.replace(/^\+/, "") } : { recipient: to.userId };
}

export type Sent =
  | { ok: true; messageId: string; recipient: WhatsappUser | null }
  | MetaRefusal
  | OutcomeUnknown;

/** What a message says, as the Graph API takes it beside its recipient. */
type MessageContent =
  | { type: "text"; text: { body: string; preview_url: boolean } }
  | {
      type: "template";
      template: {
        name: string;
        language: { code: string };
        components?: ReturnType<typeof componentsToSend>;
      };
    };

async function sendMessage(
  token: string,
  phoneNumberId: string,
  to: Recipient,
  content: MessageContent,
): Promise<Sent> {
  // Written before the call, so a malformed message throws as the product's mistake, not as an
  // unknown outcome.
  const json = JSON.stringify({
    messaging_product: "whatsapp",
    recipient_type: "individual",
    ...addressOf(to),
    ...content,
  });
  let answer: Answer;
  try {
    answer = await call(`${id(phoneNumberId)}/messages`, token, { method: "POST", json });
  } catch (error) {
    // No answer in time, or one that is neither Meta's acceptance nor its error: the message
    // may have gone out, so the product must not send it again as if refused.
    log.warn("graph-api", "a send's answer did not come or could not be read", {
      error: errorClass(error),
    });
    return { ok: false, reason: "outcomeUnknown" };
  }
  if (!answer.ok) {
    return answer;
  }
  const { messages: message, contacts: contact } = fieldsOf(sendAnswer, answer.body);
  if (typeof message?.id !== "string") {
    log.warn("graph-api", "Meta accepted a send without the message's id");
    return { ok: false, reason: "outcomeUnknown" };
  }
  const phone = contact?.wa_id ?? null;
  const userId = contact?.user_id ?? null;
  return {
    ok: true,
    messageId: message.id,
    recipient:
      phone === null && userId === null
        ? null
        : { phone: phone === null ? null : `+${phone}`, userId, username: null },
  };
}

/** The bytes of a media, streamed from Meta's media host. */
export interface MediaStream {
  mimeType: string;
  body: ReadableStream<Uint8Array>;
  partial: boolean;
  length: string | null;
  acceptRanges: string | null;
  contentRange: string | null;
}

export interface AccountNumber {
  phoneNumberId: string;
  displayNumber: string;
  onBusinessApp: boolean | null;
}

export const graphApi = {
  sendTemplate(token: string, phoneNumberId: string, message: TemplateMessage) {
    const components = componentsToSend(message);
    return sendMessage(token, phoneNumberId, message.to, {
      type: "template",
      template: {
        name: message.templateName,
        language: { code: message.languageCode },
        ...(components.length > 0 && { components }),
      },
    });
  },

  sendText(token: string, phoneNumberId: string, to: Recipient, body: string) {
    return sendMessage(token, phoneNumberId, to, {
      type: "text",
      text: { body, preview_url: false },
    });
  },

  async showTyping(token: string, phoneNumberId: string, messageId: string): Promise<Answer> {
    return call(`${id(phoneNumberId)}/messages`, token, {
      method: "POST",
      body: {
        messaging_product: "whatsapp",
        status: "read",
        message_id: messageId,
        typing_indicator: { type: "text" },
      },
    });
  },

  /** Describes the media, then streams its bytes, all of them or `range`, from Meta's media host. */
  async openMedia(
    token: string,
    phoneNumberId: string,
    mediaId: string,
    range: string | null,
  ): Promise<Answer<MediaStream>> {
    // Meta checks the media belongs to the number.
    const described = await call(id(mediaId), token, { query: { phone_number_id: phoneNumberId } });
    if (!described.ok) {
      return described;
    }
    const { url, mime_type: mimeType } = fieldsOf(mediaAnswer, described.body);
    if (url === null || mimeType === null) {
      throw new Error("The Graph API described a media without its link and type");
    }
    const response = await fromMediaHost(url, token, range);
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      // The host's refusal, such as an expired link: not Meta's refusal of the token.
      return {
        ok: false,
        reason: "metaRefused",
        metaError: { code: null, message: `Meta's media host answered ${response.status}` },
      };
    }
    return {
      ok: true,
      body: {
        mimeType,
        // oxlint-disable-next-line typescript/no-unsafe-assignment -- Workers types a fetched body as `ReadableStream<any>`; its chunks are bytes.
        body: response.body,
        partial: response.status === 206,
        length: response.headers.get("content-length"),
        acceptRanges: response.headers.get("accept-ranges"),
        contentRange: response.headers.get("content-range"),
      },
    };
  },

  async createTemplate(token: string, accountId: string, draft: TemplateDraft) {
    const answer = await call(`${id(accountId)}/message_templates`, token, {
      method: "POST",
      body: {
        name: draft.name,
        language: draft.languageCode,
        category: "UTILITY",
        parameter_format: "NAMED",
        components: componentsToCreate(draft),
      },
    });
    if (!answer.ok) {
      return answer;
    }
    const { id: templateId, status } = fieldsOf(templateAnswer, answer.body);
    if (templateId === null || status === null) {
      throw new Error("The Graph API accepted a template without returning its id and status");
    }
    return { ok: true, templateId, status } as const;
  },

  async readTemplate(token: string, templateId: string) {
    const answer = await call(id(templateId), token, {
      query: { fields: "status,rejected_reason" },
    });
    if (!answer.ok) {
      return answer;
    }
    const { status, rejected_reason: reason } = fieldsOf(templateAnswer, answer.body);
    if (status === null) {
      throw new Error("The Graph API returned a template without its status");
    }
    return { ok: true, status, rejectedReason: reason !== "NONE" ? reason : null } as const;
  },

  /** Every template name on the account, page by page. */
  async templateNames(token: string, accountId: string) {
    // Every name, not a `name` filter: Meta does not document how that one matches.
    const query = new URLSearchParams({ fields: "name", limit: "100" });
    let page: string | undefined =
      `${graph}/${id(accountId)}/message_templates?${query.toString()}`;
    const names: string[] = [];
    while (page) {
      const answer = await answerOf(
        await fetch(page, {
          headers: { authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(callDeadlineMs),
          redirect: "manual",
        }),
      );
      if (!answer.ok) {
        return answer;
      }
      const { data, paging } = fieldsOf(templateListAnswer, answer.body);
      if (data === null) {
        throw new Error("The Graph API listed templates without their data");
      }
      for (const template of data) {
        if (typeof template?.name === "string") {
          names.push(template.name);
        }
      }
      page = nextPage(paging?.next);
    }
    return { ok: true, names } as const;
  },

  /** The business token for the code the signup popup returned. */
  async exchangeCode(appId: string, appSecret: string, code: string) {
    const query = new URLSearchParams({ client_id: appId, client_secret: appSecret, code });
    const answer = await answerOf(
      await fetch(`${graph}/oauth/access_token?${query.toString()}`, {
        signal: AbortSignal.timeout(callDeadlineMs),
        redirect: "manual",
      }),
    );
    if (!answer.ok) {
      return answer;
    }
    const { access_token: token } = fieldsOf(tokenAnswer, answer.body);
    if (token === null) {
      throw new Error("The Graph API exchanged the code without returning a token");
    }
    return { ok: true, token } as const;
  },

  /** The Meta user the token was granted by, as Meta's deauthorize callback names them; `null` when Meta does not say. */
  async tokenUser(appId: string, appSecret: string, token: string): Promise<string | null> {
    const answer = await call("debug_token", `${appId}|${appSecret}`, {
      query: { input_token: token },
    });
    return answer.ok ? (fieldsOf(debugTokenAnswer, answer.body).data?.user_id ?? null) : null;
  },

  /** The account's numbers: its own list, so a number of another account is not taken on the browser's word. */
  async accountNumbers(token: string, accountId: string): Promise<Answer<AccountNumber[]>> {
    const answer = await call(`${id(accountId)}/phone_numbers`, token, {
      query: { fields: "id,display_phone_number,is_on_biz_app", limit: "100" },
    });
    if (!answer.ok) {
      return answer;
    }
    const numbers = phoneNumbersAnswer.safeParse(asFields(answer.body));
    if (!numbers.success) {
      throw new Error("The Graph API listed the account's numbers without a list of them");
    }
    return {
      ok: true,
      body: (numbers.data.data ?? []).flatMap((number) =>
        number?.id && number.display_phone_number
          ? [
              {
                phoneNumberId: number.id,
                displayNumber: number.display_phone_number,
                onBusinessApp: number.is_on_biz_app,
              },
            ]
          : [],
      ),
    };
  },

  async messagingLimit(token: string, phoneNumberId: string): Promise<Answer<string | null>> {
    const answer = await call(id(phoneNumberId), token, {
      query: { fields: "whatsapp_business_manager_messaging_limit" },
    });
    return answer.ok
      ? {
          ok: true,
          body: fieldsOf(phoneNumberAnswer, answer.body).whatsapp_business_manager_messaging_limit,
        }
      : answer;
  },

  /** Registers a new number for the Cloud API, with `pin` as its two-step verification PIN. */
  register(token: string, phoneNumberId: string, pin: string) {
    return call(`${id(phoneNumberId)}/register`, token, {
      method: "POST",
      body: { messaging_product: "whatsapp", pin },
    });
  },

  /** Subscribes underthing's Meta app to the account's webhooks. */
  subscribeApp(token: string, accountId: string) {
    return call(`${id(accountId)}/subscribed_apps`, token, { method: "POST", body: {} });
  },

  /** Asks Meta to send a coexistence number's contacts (`smb_app_state_sync`) or its chat history (`history`). */
  requestSync(token: string, phoneNumberId: string, syncType: SyncType) {
    return call(`${id(phoneNumberId)}/smb_app_data`, token, {
      method: "POST",
      body: { messaging_product: "whatsapp", sync_type: syncType },
    });
  },
};

export type SyncType = "smb_app_state_sync" | "history";

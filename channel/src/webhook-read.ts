import type {
  ChannelEvent,
  HistoryMessage,
  MessageContent,
  RejectedElement,
  WhatsappUser,
} from "@underthing/contract";
import * as z from "zod";

// Meta's WhatsApp webhook, read into the contract's events (mirana's
// ADR-0019), in Meta's own vocabulary
// (https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/reference).
// Each change, and each element of it (a message, a status, an echo, a history
// item, a contact), is read on its own, so one whose shape drifted drops none
// of its siblings: it becomes a rejected element for the customer, as does
// every element of a field the channel does not read yet. Nothing here logs.

/** Where a change goes: the connection with that phone number id, or with that WhatsApp Business account id. */
export type Route = { number: string } | { account: string };

/** A rejected element before its key is computed. */
type UnkeyedRejection = Omit<RejectedElement, "key">;

type Read = Exclude<ChannelEvent, RejectedElement> | UnkeyedRejection;

/** A change's events, in Meta's order, and where they go; `route` is `null` when the change names neither id. */
export interface ReadChange {
  route: Route | null;
  events: ChannelEvent[];
}

const digits = z.string().regex(/^\d+$/);
/** Unix seconds, as Meta sends them (digits or a number), read as milliseconds. */
const seconds = z
  .union([z.number().int(), digits.transform(Number)])
  .transform((value) => value * 1000)
  .refine((value) => Number.isSafeInteger(value) && value >= 0);
/** A limit Meta may send as a word or a number. */
const limitWord = z.union([z.string().min(1), z.number().transform(String)]);

const metaWebhook = z.object({
  object: z.literal("whatsapp_business_account"),
  entry: z.array(z.unknown()),
});

/** An entry: its id is the WhatsApp Business account's, its time when Meta says its changes happened. */
const metaEntry = z.looseObject({
  id: z.string().optional(),
  time: z.unknown().optional(),
  changes: z.array(z.unknown()),
});

const metaChange = z.looseObject({ field: z.string(), value: z.looseObject({}) });
type ChangeValue = z.infer<typeof metaChange>["value"];

/** The number a change is for, read on its own, so a change that does not read still routes. */
const changeNumber = z.looseObject({
  value: z.looseObject({ metadata: z.looseObject({ phone_number_id: digits }) }),
});
const changeField = z.looseObject({ field: z.string() });

/** The account a `PARTNER_REMOVED` names, which may differ from the entry's id. */
const changeAccount = z.looseObject({
  value: z.looseObject({ waba_info: z.looseObject({ waba_id: digits }) }),
});

const metaContact = z.looseObject({
  wa_id: digits.optional(),
  user_id: z.string().min(1).optional(),
  profile: z
    .looseObject({ name: z.string().optional(), username: z.string().optional() })
    .optional(),
});

const messageBody = z.looseObject({
  type: z.string(),
  text: z.looseObject({ body: z.string() }).optional(),
  /** A reaction, or, with no emoji (or an empty one), its removal. */
  reaction: z
    .looseObject({ message_id: z.string().min(1), emoji: z.string().optional() })
    .optional(),
  /** A template's quick-reply button the user tapped: its label and the payload set when it was sent. */
  button: z.looseObject({ text: z.string(), payload: z.string().optional() }).optional(),
  interactive: z
    .looseObject({
      button_reply: z.looseObject({ title: z.string() }).optional(),
      list_reply: z.looseObject({ title: z.string() }).optional(),
    })
    .optional(),
  /** The message it answers; a forwarded message's context names none. */
  context: z.looseObject({ id: z.string().min(1).optional() }).optional(),
});

const captioned = z.looseObject({ caption: z.string().optional() });

const metaMessage = messageBody.extend({
  /** The sender's WhatsApp id, their number in digits; left out when Meta does not share it. */
  from: digits.optional(),
  from_user_id: z.string().min(1).optional(),
  id: z.string().min(1),
  timestamp: seconds,
  edit: z.looseObject({ original_message_id: z.string().min(1), message: messageBody }).optional(),
  revoke: z.looseObject({ original_message_id: z.string().min(1) }).optional(),
});

const metaEcho = metaMessage.extend({
  to: digits.optional(),
  to_user_id: z.string().min(1).optional(),
});

const metaStatus = z.looseObject({
  id: z.string().min(1),
  status: z.string(),
  timestamp: seconds,
  recipient_id: digits.optional(),
  recipient_user_id: z.string().min(1).optional(),
  errors: z.array(z.looseObject({ code: z.number(), title: z.string().optional() })).optional(),
});

const metaHistoryMessage = metaMessage.extend({
  history_context: z.looseObject({ status: z.string().optional() }).optional(),
});

const metaHistoryChunk = z.looseObject({
  metadata: z.looseObject({
    phase: z.number().int(),
    chunk_order: z.number().int(),
    progress: z.number(),
  }),
  threads: z.array(z.unknown()),
});

const metaThread = z.looseObject({
  /** The user's number, in digits, when Meta shares it. */
  id: z.string().optional(),
  context: z
    .looseObject({
      wa_id: digits.optional(),
      user_id: z.string().min(1).optional(),
      username: z.string().optional(),
    })
    .optional(),
  messages: z.array(z.unknown()),
});

const businessMetadata = z.looseObject({
  metadata: z.looseObject({ display_phone_number: digits }),
});

const metaHistoryErrors = z.looseObject({
  errors: z.array(z.looseObject({ code: z.number() })).min(1),
});

/** Meta's error code when the business declined to share its history. */
const historyDeclinedCode = 2593109;

const metaStateSync = z.looseObject({
  type: z.literal("contact"),
  action: z.enum(["add", "remove"]),
  contact: z.looseObject({
    phone_number: digits.optional(),
    user_id: z.string().min(1).optional(),
    username: z.string().optional(),
    full_name: z.string().optional(),
    first_name: z.string().optional(),
  }),
  metadata: z.looseObject({ timestamp: seconds }),
});

const metaTemplateStatus = z.looseObject({
  event: z.string(),
  message_template_id: digits,
  reason: z.string().nullish(),
});

/** A move done, or, with no `previous_category`, one Meta warns of. */
const metaCategoryUpdate = z.looseObject({
  message_template_id: digits,
  previous_category: z.string().optional(),
  new_category: z.string().optional(),
  correct_category: z.string().optional(),
});

const metaAccountUpdate = z.looseObject({
  event: z.string(),
  restriction_info: z
    .array(z.looseObject({ restriction_type: z.string(), expiration: seconds.optional() }))
    .optional(),
  ban_info: z.looseObject({ waba_ban_state: z.string() }).optional(),
  disconnection_info: z
    .looseObject({ reason: z.string().optional(), initiated_by: z.string().optional() })
    .optional(),
});

/**
 * The app an uninstall names, and the account it was uninstalled from: without
 * it the change would go to the entry's id, which can be another account.
 * Read apart, so another event's `waba_info` cannot fail it.
 */
const uninstalledApp = z.looseObject({
  waba_info: z.looseObject({ waba_id: digits, partner_app_id: z.string() }),
});

/** The limit, under its newer name first. */
const metaQualityUpdate = z.looseObject({
  event: z.string().optional(),
  current_limit: limitWord.optional(),
  max_daily_conversations_per_business: limitWord.optional(),
});

/** The fields a change about one number comes in; the others are about the account. */
const numberFields = new Set(["messages", "smb_message_echoes", "history", "smb_app_state_sync"]);

/** `element` as Meta sent it, with where `error` found its shape broke: keys and indexes, no values. */
function rejected(field: string | null, element: unknown, issues: string[]): UnkeyedRejection {
  return { kind: "rejected", field, element: JSON.stringify(element) ?? "null", issues };
}

function issuesOf(error: z.ZodError) {
  return error.issues.map((issue) => issue.path.map(String).join("."));
}

/** `element` read with `schema`; or null, with its rejection added to `out`. */
function readOrRejectElement<T>(
  field: string,
  schema: z.ZodType<T>,
  element: unknown,
  out: Read[],
): T | null {
  const parsed = schema.safeParse(element);
  if (!parsed.success) {
    out.push(rejected(field, element, issuesOf(parsed.error)));
    return null;
  }
  return parsed.data;
}

/** The list at `value[key]`, or the whole of it rejected when it is not a list; empty when absent. */
function listAt(field: string, value: ChangeValue, key: string, out: Read[]) {
  const list = value[key];
  if (list === undefined) {
    return [];
  }
  if (!Array.isArray(list)) {
    out.push(rejected(field, list, [key]));
    return [];
  }
  const items: unknown[] = list;
  return items;
}

/** A user, or `null` when Meta named them by neither number nor id. */
function userOf(
  phoneDigits: string | undefined,
  userId: string | undefined,
  username: string | undefined,
): WhatsappUser | null {
  if (phoneDigits === undefined && userId === undefined) {
    return null;
  }
  return {
    phone: phoneDigits === undefined ? null : `+${phoneDigits}`,
    userId: userId ?? null,
    username: username ?? null,
  };
}

/** The contacts block that names the users of a change, found by id or by number. */
function contactsOf(field: string, value: ChangeValue, out: Read[]) {
  const contacts = listAt(field, value, "contacts", out).flatMap((contact) => {
    const parsed = metaContact.safeParse(contact);
    if (!parsed.success) {
      out.push(rejected(field, contact, issuesOf(parsed.error)));
      return [];
    }
    return [parsed.data];
  });
  return (phoneDigits: string | undefined, userId: string | undefined) =>
    contacts.find((contact) => userId !== undefined && contact.user_id === userId) ??
    contacts.find((contact) => phoneDigits !== undefined && contact.wa_id === phoneDigits);
}

type MessageBody = z.infer<typeof messageBody>;

/** A text's body, a caption, a reaction's emoji or a tapped button's label. */
function textOf(message: MessageBody): string | null {
  if (message.reaction) {
    return message.reaction.emoji ?? "";
  }
  const media = message[message.type];
  const caption = captioned.safeParse(media).data?.caption;
  return (
    message.text?.body ??
    message.button?.text ??
    message.interactive?.button_reply?.title ??
    message.interactive?.list_reply?.title ??
    caption ??
    null
  );
}

/** What `body` says; `payload` is the message object as Meta sent it. */
function contentOf(body: MessageBody, payload: unknown): MessageContent {
  return {
    type: body.type,
    text: textOf(body),
    payload: JSON.stringify(payload),
    ...(body.reaction && { reactsTo: body.reaction.message_id }),
    ...(body.context?.id !== undefined && { repliesTo: body.context.id }),
  };
}

type MetaMessage = z.infer<typeof metaMessage>;

/** An edit or a revoke of an earlier message, by the user or the business, else `null`. */
function changeOf(
  message: MetaMessage,
  element: unknown,
  user: WhatsappUser,
  byBusiness: boolean,
): Read | null {
  if (message.type === "edit" && message.edit) {
    return {
      kind: "edit",
      whatsappId: message.id,
      originalId: message.edit.original_message_id,
      user,
      byBusiness,
      at: message.timestamp,
      ...contentOf(message.edit.message, element),
    };
  }
  if (message.type === "revoke" && message.revoke) {
    return {
      kind: "revoke",
      whatsappId: message.id,
      originalId: message.revoke.original_message_id,
      user,
      byBusiness,
      at: message.timestamp,
    };
  }
  return null;
}

/**
 * The object a message of its type must carry, when it is missing: an
 * `edit`, `revoke` or `text` without it is not read, nor an edit whose new
 * content lacks its own.
 */
function missingBody(message: MessageBody): string | null {
  const required = ["edit", "revoke", "text"];
  if (required.includes(message.type) && message[message.type] === undefined) {
    return message.type;
  }
  // The edited content is read one level deep: it must carry its own body, and is no edit itself.
  const edited = metaMessage.shape.edit.safeParse(message.edit).data?.message;
  if (edited) {
    const ownBody = ["text"].includes(edited.type) ? edited[edited.type] !== undefined : true;
    if (!ownBody || edited.type === "edit" || edited.type === "revoke") {
      return "edit.message";
    }
  }
  return null;
}

/** A `messages` change: what users sent, edited or deleted, and what happened to the business's messages. */
function readMessages(field: string, value: ChangeValue, out: Read[]) {
  const contactOf = contactsOf(field, value, out);
  for (const element of listAt(field, value, "messages", out)) {
    const message = readOrRejectElement(field, metaMessage, element, out);
    if (!message) {
      continue;
    }
    const missing = missingBody(message);
    if (missing) {
      out.push(rejected(field, element, [missing]));
      continue;
    }
    const contact = contactOf(message.from, message.from_user_id);
    const from = userOf(message.from, message.from_user_id, contact?.profile?.username);
    if (!from) {
      out.push(rejected(field, element, ["from"]));
      continue;
    }
    const changed = changeOf(message, element, from, false);
    if (changed) {
      out.push(changed);
      continue;
    }
    out.push({
      kind: "message",
      whatsappId: message.id,
      from,
      profileName: contact?.profile?.name ?? null,
      sentAt: message.timestamp,
      ...contentOf(message, element),
      ...(message.button?.payload !== undefined && { buttonPayload: message.button.payload }),
    });
  }
  for (const element of listAt(field, value, "statuses", out)) {
    const status = readOrRejectElement(field, metaStatus, element, out);
    if (!status) {
      continue;
    }
    const contact = contactOf(status.recipient_id, status.recipient_user_id);
    out.push({
      kind: "status",
      whatsappId: status.id,
      status: status.status,
      at: status.timestamp,
      recipient: userOf(
        status.recipient_id ?? contact?.wa_id,
        status.recipient_user_id ?? contact?.user_id,
        contact?.profile?.username,
      ),
      errors: (status.errors ?? []).map(({ code, title }) => ({ code, title: title ?? "" })),
    });
  }
  // Meta's errors about the number itself, not about a message: handed over unread.
  for (const element of listAt(field, value, "errors", out)) {
    out.push(rejected(field, element, ["errors"]));
  }
}

/** A `smb_message_echoes` change: what the business sent, edited or deleted from the WhatsApp Business app. */
function readEchoes(field: string, value: ChangeValue, out: Read[]) {
  const contactOf = contactsOf(field, value, out);
  for (const element of listAt(field, value, "message_echoes", out)) {
    const echo = readOrRejectElement(field, metaEcho, element, out);
    if (!echo) {
      continue;
    }
    const missing = missingBody(echo);
    if (missing) {
      out.push(rejected(field, element, [missing]));
      continue;
    }
    const to = userOf(
      echo.to,
      echo.to_user_id,
      contactOf(echo.to, echo.to_user_id)?.profile?.username,
    );
    if (!to) {
      out.push(rejected(field, element, ["to"]));
      continue;
    }
    out.push(
      changeOf(echo, element, to, true) ?? {
        kind: "echo",
        whatsappId: echo.id,
        to,
        sentAt: echo.timestamp,
        ...contentOf(echo, element),
      },
    );
  }
}

/** The business's own number, as the change's metadata gives it in digits. */
function businessNumberOf(value: ChangeValue) {
  return businessMetadata.safeParse(value).data?.metadata.display_phone_number;
}

/** One history chunk's threads; a message that does not read is rejected on its own, the rest kept. */
function threadsOf(
  field: string,
  businessNumber: string | undefined,
  threads: unknown[],
  out: Read[],
) {
  const read: { user: WhatsappUser; messages: HistoryMessage[] }[] = [];
  for (const element of threads) {
    const thread = metaThread.safeParse(element);
    if (!thread.success) {
      out.push(rejected(field, element, issuesOf(thread.error)));
      continue;
    }
    const { context = {}, id, messages } = thread.data;
    const phone = context.wa_id ?? digits.safeParse(id).data;
    const user = userOf(phone, context.user_id, context.username);
    if (!user) {
      out.push(rejected(field, element, ["context"]));
      continue;
    }
    const historyMessages = messages.flatMap((messageElement): HistoryMessage[] => {
      const message = readOrRejectElement(field, metaHistoryMessage, messageElement, out);
      if (!message) {
        return [];
      }
      const missing = missingBody(message);
      if (missing) {
        out.push(rejected(field, messageElement, [missing]));
        return [];
      }
      // A user's message carries their id or comes from their number; the business's from its own.
      const fromBusiness =
        message.from_user_id === undefined &&
        (message.from === businessNumber || phone === undefined || message.from !== phone);
      return [
        {
          whatsappId: message.id,
          fromBusiness,
          sentAt: message.timestamp,
          status: message.history_context?.status ?? null,
          ...contentOf(message, messageElement),
        },
      ];
    });
    read.push({ user, messages: historyMessages });
  }
  return read;
}

/**
 * A `history` change: chunks of the chat history a coexistence customer
 * shared, or their refusal, and the content of history media sent later.
 */
function readHistory(field: string, value: ChangeValue, out: Read[]) {
  for (const element of listAt(field, value, "history", out)) {
    const declined = metaHistoryErrors.safeParse(element);
    if (declined.success) {
      if (declined.data.errors.some(({ code }) => code === historyDeclinedCode)) {
        out.push({ kind: "historyDeclined" });
      } else {
        out.push(rejected(field, element, ["errors"]));
      }
      continue;
    }
    const chunk = readOrRejectElement(field, metaHistoryChunk, element, out);
    if (!chunk) {
      continue;
    }
    const { phase, chunk_order: chunkOrder, progress } = chunk.metadata;
    // The chunk first, then what of it did not read.
    const unread: Read[] = [];
    const threads = threadsOf(field, businessNumberOf(value), chunk.threads, unread);
    out.push({ kind: "history", phase, chunkOrder, progress, threads });
    for (const one of unread) {
      out.push(one);
    }
  }
  // History media comes later in the `history` field: the user's as messages, the business's as echoes.
  const contactOf = contactsOf(field, value, out);
  const media = [
    ...listAt(field, value, "messages", out).map((element) => ({ element, fromBusiness: false })),
    ...listAt(field, value, "message_echoes", out).map((element) => ({
      element,
      fromBusiness: true,
    })),
  ];
  for (const { element, fromBusiness: echoed } of media) {
    const media = readOrRejectElement(field, metaEcho, element, out);
    if (!media) {
      continue;
    }
    const missing = missingBody(media);
    if (missing) {
      out.push(rejected(field, element, [missing]));
      continue;
    }
    const fromBusiness = echoed || media.to !== undefined || media.to_user_id !== undefined;
    const [phone, userId] = fromBusiness
      ? [media.to, media.to_user_id]
      : [media.from, media.from_user_id];
    const user = userOf(phone, userId, contactOf(phone, userId)?.profile?.username);
    if (!user) {
      out.push(rejected(field, element, [fromBusiness ? "to" : "from"]));
      continue;
    }
    out.push({
      kind: "historyMedia",
      whatsappId: media.id,
      user,
      fromBusiness,
      sentAt: media.timestamp,
      ...contentOf(media, element),
    });
  }
}

/** A `smb_app_state_sync` change: contacts added, edited or removed in the WhatsApp Business app. */
function readStateSync(field: string, value: ChangeValue, out: Read[]) {
  for (const element of listAt(field, value, "state_sync", out)) {
    const sync = readOrRejectElement(field, metaStateSync, element, out);
    if (!sync) {
      continue;
    }
    const { contact } = sync;
    const user = userOf(contact.phone_number, contact.user_id, contact.username);
    if (!user) {
      out.push(rejected(field, element, ["contact"]));
      continue;
    }
    out.push({
      kind: "contact",
      action: sync.action,
      user,
      fullName: contact.full_name ?? null,
      firstName: contact.first_name ?? null,
      at: sync.metadata.timestamp,
    });
  }
}

/** Business-started messaging, the restriction `restricted` and `unrestricted` carry; the rest go in `otherRestrictions`. */
const businessInitiated = "RESTRICTED_BIZ_INITIATED_MESSAGING";

/** The latest of `expirations`; `null` when one of them has none (until Meta lifts it). */
function latestOf(expirations: (number | undefined)[]): number | null {
  // A loop, not `Math.max(...)`: the list can be longer than a call's arguments.
  let until: number | null = null;
  for (const expiration of expirations) {
    if (expiration === undefined) {
      return null;
    }
    until = Math.max(until ?? expiration, expiration);
  }
  return until;
}

/** The events of an `account_update`, at Meta's time `at`; `null` for one the channel does not read. */
function accountEventsOf(update: z.infer<typeof metaAccountUpdate>, at: number): Read[] | null {
  const { event, restriction_info: restrictions = [], ban_info: ban } = update;
  switch (event) {
    case "ACCOUNT_RESTRICTION": {
      const held = restrictions.filter((one) => one.restriction_type === businessInitiated);
      const others = restrictions
        .filter((one) => one.restriction_type !== businessInitiated)
        .map((one) => ({ type: one.restriction_type, until: one.expiration ?? null }));
      return [
        held.length === 0
          ? { kind: "unrestricted", at }
          : { kind: "restricted", until: latestOf(held.map((one) => one.expiration)), at },
        // Every update lists all the restrictions in force, so an empty list lifts the others.
        { kind: "otherRestrictions", restrictions: others, at },
      ];
    }
    case "DISABLED_UPDATE":
      return ban?.waba_ban_state === "DISABLE"
        ? [{ kind: "disabled", at }]
        : ban?.waba_ban_state === "REINSTATE"
          ? [{ kind: "reinstated", at }]
          : null;
    case "PARTNER_REMOVED":
      return [
        {
          kind: "partnerRemoved",
          reason: update.disconnection_info?.reason ?? null,
          initiatedBy: update.disconnection_info?.initiated_by ?? null,
          at,
        },
      ];
    case "ACCOUNT_OFFBOARDED":
      return [{ kind: "accountOffboarded", at }];
    case "ACCOUNT_RECONNECTED":
      return [{ kind: "accountReconnected", at }];
    default:
      return null;
  }
}

/**
 * The business removed an app from its connected apps, which revokes the
 * signup's token: underthing's app (`appId`) reads as `partnerRemoved`, and
 * another app's, or any with `appId` unset, reaches the product unread.
 */
function readUninstall(
  field: string,
  value: ChangeValue,
  out: Read[],
  at: number,
  appId: string | null,
) {
  const uninstall = readOrRejectElement(field, uninstalledApp, value, out);
  if (!uninstall) {
    return;
  }
  if (appId === null || uninstall.waba_info.partner_app_id !== appId) {
    out.push(rejected(field, value, ["event"]));
    return;
  }
  out.push({ kind: "partnerRemoved", reason: "PARTNER_APP_UNINSTALLED", initiatedBy: null, at });
}

/**
 * A change about the account: a template's status or category, or the
 * number's limits and lifecycle, each at `at`, Meta's time for its entry.
 */
function readAccountChange(
  field: string,
  value: ChangeValue,
  out: Read[],
  at: number | null,
  appId: string | null,
) {
  // Without a time it can be told apart by, an account event is not read: the product gets it unread.
  if (at === null) {
    out.push(rejected(field, value, ["time"]));
    return;
  }
  switch (field) {
    case "message_template_status_update": {
      const status = readOrRejectElement(field, metaTemplateStatus, value, out);
      if (status) {
        const reason = status.reason && status.reason !== "NONE" ? status.reason : null;
        out.push({
          kind: "templateStatus",
          metaId: status.message_template_id,
          event: status.event,
          reason,
          at,
        });
      }
      return;
    }
    case "template_category_update": {
      const update = readOrRejectElement(field, metaCategoryUpdate, value, out);
      // A move done names the new category; a warning, the category the template will move to.
      const category =
        update &&
        (update.previous_category !== undefined
          ? update.new_category
          : (update.correct_category ?? update.new_category));
      if (update && category) {
        out.push({
          kind: "templateCategory",
          metaId: update.message_template_id,
          previousCategory: update.previous_category ?? null,
          category,
          at,
        });
      } else if (update) {
        out.push(rejected(field, value, ["new_category"]));
      }
      return;
    }
    case "account_update": {
      const update = readOrRejectElement(field, metaAccountUpdate, value, out);
      if (update?.event === "PARTNER_APP_UNINSTALLED") {
        readUninstall(field, value, out, at, appId);
        return;
      }
      const events = update && accountEventsOf(update, at);
      if (events) {
        for (const event of events) {
          out.push(event);
        }
      } else if (update) {
        // An event the channel does not read yet reaches the product unread, as `rejected`.
        out.push(rejected(field, value, ["event"]));
      }
      return;
    }
    case "phone_number_quality_update": {
      const update = readOrRejectElement(field, metaQualityUpdate, value, out);
      // A throughput upgrade is not a messaging limit.
      const limit =
        update &&
        update.event !== "THROUGHPUT_UPGRADE" &&
        (update.max_daily_conversations_per_business ?? update.current_limit);
      if (limit) {
        out.push({ kind: "messagingLimit", limit, at });
      } else if (update) {
        out.push(rejected(field, value, ["current_limit"]));
      }
      return;
    }
    default:
      // A field the channel does not read yet reaches the product unread, as `rejected`.
      out.push(rejected(field, value, ["field"]));
  }
}

const readers = new Map<string, (field: string, value: ChangeValue, out: Read[]) => void>([
  ["messages", readMessages],
  ["smb_message_echoes", readEchoes],
  ["history", readHistory],
  ["smb_app_state_sync", readStateSync],
]);

/** Where a change goes: its number for a change about one number, else its account. */
function routeOf(raw: unknown, accountId: string | undefined): Route | null {
  const field = changeField.safeParse(raw).data?.field;
  const number = changeNumber.safeParse(raw).data?.value.metadata.phone_number_id;
  if (number !== undefined && (field === undefined || numberFields.has(field))) {
    return { number };
  }
  // A `PARTNER_REMOVED` names the account in `waba_info`; the entry's id may be another.
  const account = changeAccount.safeParse(raw).data?.value.waba_info.waba_id ?? accountId;
  return account === undefined ? null : { account };
}

interface ReadOne {
  route: Route | null;
  read: Read[];
}

function readChange(
  raw: unknown,
  accountId: string | undefined,
  at: number | null,
  appId: string | null,
): ReadOne {
  const route = routeOf(raw, accountId);
  const change = metaChange.safeParse(raw);
  if (!change.success) {
    const field = changeField.safeParse(raw).data?.field ?? null;
    return { route, read: [rejected(field, raw, issuesOf(change.error))] };
  }
  const { field, value } = change.data;
  const read: Read[] = [];
  const readNumberChange = readers.get(field);
  if (readNumberChange) {
    readNumberChange(field, value, read);
  } else {
    readAccountChange(field, value, read, at, appId);
  }
  return { route, read };
}

const encoder = new TextEncoder();

/** The SHA-256, in hex, of `[field, element]` as JSON: the same element delivered again has the same key. */
export async function rejectedKey(field: string | null, element: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    encoder.encode(JSON.stringify([field, element])),
  );
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function keyed(read: Read[]): Promise<ChannelEvent[]> {
  return Promise.all(
    read.map(async (event) =>
      event.kind === "rejected"
        ? { ...event, key: await rejectedKey(event.field, event.element) }
        : event,
    ),
  );
}

/**
 * Reads a template's id as the digits Meta sent: Meta sends it as a JSON
 * number, which can be past JavaScript's safe integers.
 */
function keepTemplateIdDigits(key: string, value: unknown, context?: { source?: string }) {
  return key === "message_template_id" && typeof value === "number" && context?.source
    ? context.source
    : value;
}

const maxNesting = 64;

/** How deep `body`'s arrays and objects go, counted without recursion and outside strings. */
function nestingOf(body: string): number {
  let depth = 0;
  let deepest = 0;
  let inString = false;
  for (let index = 0; index < body.length; index++) {
    const char = body[index];
    if (inString) {
      if (char === "\\") {
        index++;
      } else if (char === '"') {
        inString = false;
      }
    } else if (char === '"') {
      inString = true;
    } else if (char === "{" || char === "[") {
      depth++;
      deepest = Math.max(deepest, depth);
    } else if (char === "}" || char === "]") {
      depth--;
    }
  }
  return deepest;
}

/** An entry's time as an event's `at`: `receivedAt` when Meta sent none, `null` when it does not read. */
function entryTime(time: unknown, receivedAt: number): number | null {
  if (time === undefined) {
    return receivedAt;
  }
  const read = seconds.safeParse(time);
  return read.success ? read.data : null;
}

/**
 * A signed webhook body's changes, each with its events in Meta's order and
 * where they go; `null` when the body is not Meta's webhook at all. An entry
 * that does not read is one rejected element with no route. `appId` is
 * underthing's Meta app, `null` when it is not set.
 */
export async function readWebhook(
  body: string,
  appId: string | null,
): Promise<ReadChange[] | null> {
  // Meta's webhook is a handful of levels deep. A body nested far deeper could
  // exhaust the stack when its elements are written back as text, so it is not
  // read at all.
  if (nestingOf(body) > maxNesting) {
    return null;
  }
  let json: unknown;
  try {
    json = JSON.parse(body, keepTemplateIdDigits);
  } catch {
    return null;
  }
  const payload = metaWebhook.safeParse(json);
  if (!payload.success) {
    return null;
  }
  const changes: ReadChange[] = [];
  // An entry without its time takes the call's: never older than Meta's own.
  const receivedAt = Date.now();
  for (const raw of payload.data.entry) {
    const entry = metaEntry.safeParse(raw);
    if (!entry.success) {
      changes.push({
        route: null,
        events: await keyed([rejected(null, raw, issuesOf(entry.error))]),
      });
      continue;
    }
    for (const rawChange of entry.data.changes) {
      const { route, read } = readChange(
        rawChange,
        entry.data.id,
        entryTime(entry.data.time, receivedAt),
        appId,
      );
      changes.push({ route, events: await keyed(read) });
    }
  }
  return changes;
}

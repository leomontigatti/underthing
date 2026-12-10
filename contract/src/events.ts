import type { contractVersion } from "./index.ts";

// The events underthing hands a product: Meta's WhatsApp webhook, read once,
// here, into the product's terms (mirana's ADR-0019). The words Meta uses for
// a status or a category are passed as Meta sends them; a product maps them.

/**
 * A WhatsApp user, as Meta names them: by phone number when Meta gives it,
 * and by business-scoped user id. Coexistence's webhooks (and, as Meta rolls
 * out usernames, any webhook) may leave the phone number out. At least one
 * of `phone` and `userId` is set.
 */
export interface WhatsappUser {
  /** E.164, `+` included; `null` when Meta left it out. */
  phone: string | null;
  /** Meta's business-scoped user id; `null` when Meta gave none. */
  userId: string | null;
  /** The user's WhatsApp username, when they adopted one. */
  username: string | null;
}

/** What a message says, read from Meta's message object, which `payload` keeps whole. */
export interface MessageContent {
  /** Meta's message type: `text`, `image`, `audio`, `reaction`, `button`, … */
  type: string;
  /** A text's body, a caption, a reaction's emoji (empty for one taken back) or a tapped button's label; `null` for other types. */
  text: string | null;
  /** The message object as Meta sent it, JSON. */
  payload: string;
  /** The message a reaction is to. */
  reactsTo?: string;
  /** The message it answers; a forwarded message names none. */
  repliesTo?: string;
}

/** A message a WhatsApp user sent the business. */
export interface IncomingMessage extends MessageContent {
  kind: "message";
  /** Meta's message id (`wamid.…`): the same message arriving twice has the same one. */
  whatsappId: string;
  from: WhatsappUser;
  /** The name on the user's WhatsApp profile, when Meta sent it. */
  profileName: string | null;
  /** When Meta says it was sent, Unix milliseconds. */
  sentAt: number;
  /** The payload set on a template's quick-reply button the user tapped. */
  buttonPayload?: string;
}

/**
 * A message was edited: `originalId`'s content is now this. By the user, or,
 * on a coexistence number, by the business in the WhatsApp Business app.
 * `type` is the edited message's own type, never `edit`: a caption edited on
 * a photo comes as `image`, with the new caption as `text`.
 */
export interface EditedMessage extends MessageContent {
  kind: "edit";
  whatsappId: string;
  originalId: string;
  /** The user of the conversation, whoever edited. */
  user: WhatsappUser;
  byBusiness: boolean;
  /** Unix milliseconds. */
  at: number;
}

/** A message was deleted, by the user or (coexistence) by the business. */
export interface RevokedMessage {
  kind: "revoke";
  whatsappId: string;
  originalId: string;
  /** The user of the conversation, whoever deleted. */
  user: WhatsappUser;
  byBusiness: boolean;
  /** Unix milliseconds. */
  at: number;
}

/**
 * A message the business sent with the WhatsApp Business app or a companion
 * device (coexistence only). An echo that edits or deletes an earlier message
 * comes as an `edit` or `revoke` event instead.
 */
export interface EchoedMessage extends MessageContent {
  kind: "echo";
  whatsappId: string;
  to: WhatsappUser;
  /** Unix milliseconds. */
  sentAt: number;
}

/** What happened to a message the business sent: Meta's word, such as `delivered`, `read` or `failed`. */
export interface MessageStatus {
  kind: "status";
  whatsappId: string;
  status: string;
  /** Unix milliseconds. */
  at: number;
  /** The recipient, when Meta names them. */
  recipient: WhatsappUser | null;
  /** Meta's errors for a `failed` status. */
  errors: { code: number; title: string }[];
}

/**
 * When Meta says an event about a template, the number or the account
 * happened (the webhook entry's time), since contract 1.1. Meta repeats a
 * whole call, so an older event can arrive after a newer one. A product that
 * keeps state from these events compares `at` per thing it updates, not per
 * event kind: per template (`metaId`) and per kind for `templateStatus` and
 * `templateCategory`, which are separate facts; for the account, `restricted`, `unrestricted` and
 * `otherRestrictions` together, since all set its restrictions; `disabled`
 * and `reinstated` together; `messagingLimit` on its own; and
 * `partnerRemoved`, `accountOffboarded` and `accountReconnected` together,
 * since all set the connection's state. It drops an event strictly older than
 * the newest it applied for that thing. Meta's time is whole seconds, so two
 * events can tie: a tie is applied, in the order the events arrive (one
 * `account_update` gives its `restricted` or `unrestricted` and its
 * `otherRestrictions` the same `at`). An event about an earlier connection
 * never reaches the product: from 1.1 the channel drops an account event
 * whose `at` falls in a second before the one in which the current
 * connection's signup began. From 1.1 the channel sets `at` on
 * every one of these events, outside a webhook call too (a `partnerRemoved`
 * from Meta's deauthorize callback carries the callback's time). Without `at`
 * (a channel before 1.1) a product applies events in the order they arrive.
 */
export interface EventTime {
  /** Unix milliseconds. */
  at?: number;
}

/** Meta reviewed a template: its event word (`APPROVED`, `REJECTED`, `PAUSED`, …) and reason. */
export interface TemplateStatus extends EventTime {
  kind: "templateStatus";
  /** Meta's template id, as digits. */
  metaId: string;
  event: string;
  /** Meta's reason, such as `INVALID_FORMAT`; `null` for none or `NONE`. */
  reason: string | null;
}

/** Meta moved a template to another category, or warns that it will (`previousCategory` is `null`). */
export interface TemplateCategory extends EventTime {
  kind: "templateCategory";
  metaId: string;
  previousCategory: string | null;
  category: string;
}

/**
 * Meta's news about the number or its account: business-started messages
 * restricted until a time (Unix milliseconds; `null`: until Meta lifts it) or
 * no longer, the account disabled or reinstated, a new messaging limit, and
 * the restrictions of other kinds in force (`otherRestrictions`, since 1.1).
 * Each carries `at` from contract 1.1 (see `EventTime`).
 */
export type NumberEvent = (
  | { kind: "restricted"; until: number | null }
  | { kind: "unrestricted" }
  | { kind: "disabled" }
  | { kind: "reinstated" }
  | { kind: "messagingLimit"; limit: string }
  | OtherRestrictions
) &
  EventTime;

/**
 * The restrictions in force on the account other than business-started
 * messaging (which `restricted` and `unrestricted` carry), as Meta lists them
 * in one `account_update`: each by Meta's word, such as
 * `RESTRICTED_CUSTOMER_INITIATED_MESSAGING` or
 * `RESTRICTED_ADD_PHONE_NUMBER_ACTION`, until a time (Unix milliseconds;
 * `null`: until Meta lifts it). It comes with every restriction update Meta
 * sends, beside its `restricted` or `unrestricted`, and an empty list says
 * none is in force any longer. Since contract 1.1; a channel before it
 * delivered these as `rejected`.
 */
export interface OtherRestrictions {
  kind: "otherRestrictions";
  restrictions: { type: string; until: number | null }[];
}

/**
 * underthing no longer serves the customer's account: the customer removed it,
 * or Meta disconnected the number (`initiatedBy` `SYSTEM`, such as after the
 * phone was inactive). The connection is failed.
 */
export interface PartnerRemoved extends EventTime {
  kind: "partnerRemoved";
  /** Meta's word, such as `ACCOUNT_DISCONNECTED` or `PRIMARY_INACTIVITY`. */
  reason: string | null;
  /** Meta's word: `USER` or `SYSTEM`. */
  initiatedBy: string | null;
}

/** A coexistence number left the platform (the connection's state becomes `offboarded`) or came back to it (`connected` again). */
export interface AccountLifecycle extends EventTime {
  kind: "accountOffboarded" | "accountReconnected";
}

/**
 * Meta refused the connection's current token on a call underthing made: the
 * connection is failed until signup runs again. A refusal of an earlier token,
 * answered late, is not delivered; `connectedAt` names the connection, so a
 * product can still drop one from before a new signup.
 */
export interface TokenRefused {
  kind: "tokenRefused";
  phoneNumberId: string;
  /** The refused connection's `connectedAt`. */
  connectedAt: number;
  code: number | null;
  message: string;
}

/** One message of the chat history a coexistence customer shared. */
export interface HistoryMessage extends MessageContent {
  whatsappId: string;
  /** Sent by the business (`true`) or by the user. */
  fromBusiness: boolean;
  /** Meta's device timestamp for it, Unix milliseconds. */
  sentAt: number;
  /** Its last delivery status, in Meta's word (`read`, `played`, …). */
  status: string | null;
}

/**
 * A chunk of the chat history a coexistence customer shared, one of its
 * three phases (0: the first day before onboarding, 1: to day 90, 2: to day
 * 180). Chunks may come out of order; `progress` 100 means the history is
 * complete. A media message comes as `media_placeholder`, and its content
 * later in a `historyMedia` event, for the last 14 days only.
 */
export interface HistoryChunk {
  kind: "history";
  phase: number;
  chunkOrder: number;
  progress: number;
  threads: { user: WhatsappUser; messages: HistoryMessage[] }[];
}

/** The content of a history message that came as `media_placeholder`. */
export interface HistoryMedia extends MessageContent {
  kind: "historyMedia";
  whatsappId: string;
  user: WhatsappUser;
  fromBusiness: boolean;
  /** Unix milliseconds. */
  sentAt: number;
}

/** The coexistence customer declined to share their chat history. */
export interface HistoryDeclined {
  kind: "historyDeclined";
}

/** A contact the coexistence customer has in the WhatsApp Business app, added, edited (`add`) or removed. */
export interface ContactChange {
  kind: "contact";
  action: "add" | "remove";
  user: WhatsappUser;
  /** As in the customer's address book; `null` on a removal. */
  fullName: string | null;
  firstName: string | null;
  /** Unix milliseconds. */
  at: number;
}

/**
 * An element of the webhook underthing could not read, or of a field it does
 * not read yet, for this customer: Meta's JSON, and where its shape broke
 * (keys and indexes, no values). It may carry a patient's words.
 */
export interface RejectedElement {
  kind: "rejected";
  /**
   * The SHA-256, as lowercase hex, of `JSON.stringify([field, element])`: the
   * same element delivered again has the same key.
   */
  key: string;
  /** The webhook field it came in, such as `messages`. */
  field: string | null;
  element: string;
  issues: string[];
}

export type ChannelEvent =
  | IncomingMessage
  | EditedMessage
  | RevokedMessage
  | EchoedMessage
  | MessageStatus
  | TemplateStatus
  | TemplateCategory
  | NumberEvent
  | PartnerRemoved
  | AccountLifecycle
  | TokenRefused
  | HistoryChunk
  | HistoryMedia
  | HistoryDeclined
  | ContactChange
  | RejectedElement;

/**
 * One customer's events of one webhook call (or one event outside a call,
 * such as `tokenRefused`), in the order Meta sent them. The same events may
 * come again: Meta repeats a whole call when any customer of it failed.
 */
export interface Delivery {
  contractVersion: typeof contractVersion;
  /** The product's own id for its customer (for mirana, the organization's). */
  customerId: string;
  events: ChannelEvent[];
}

/**
 * Whether the product stored the delivery; a thrown error counts as not `ok`.
 * For a webhook call, not `ok` answers Meta 500, and Meta retries the call
 * for up to 7 days. For an event outside a call, underthing retries it itself.
 */
export type DeliveryResult = { ok: true } | { ok: false; reason: string };

/**
 * What a product's Worker exports for underthing to call, through
 * underthing's service binding to it: a `WorkerEntrypoint` named
 * `ChannelProduct`, the name underthing's `wrangler.jsonc` binds. It stores what it is handed and
 * returns; the work that follows runs later, on the product's own time.
 * A kind it does not know is ignored, not refused.
 */
export interface ChannelProduct {
  deliverWhatsappEvents(delivery: Delivery): Promise<DeliveryResult>;
}

// The events underthing hands a product: Meta's WhatsApp webhook, read once,
// here, into the product's terms (mirana's ADR-0019). The words Meta uses for
// a status or a category are passed as Meta sends them; a product maps them.

/**
 * A WhatsApp user, as Meta names them: by phone number when Meta gives it,
 * and by business-scoped user id. Coexistence's webhooks (and, as Meta rolls
 * out usernames, any webhook) may leave the phone number out.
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
  /** The message a reaction is to. */
  reactsTo?: string;
  /** The message it answers; a forwarded message names none. */
  repliesTo?: string;
  /** The payload set on a template's quick-reply button the user tapped. */
  buttonPayload?: string;
}

/** The user edited a message they sent: `originalId`'s content is now this. */
export interface EditedMessage extends MessageContent {
  kind: "edit";
  whatsappId: string;
  originalId: string;
  from: WhatsappUser;
  /** Unix milliseconds. */
  at: number;
}

/** The user deleted a message they sent. */
export interface RevokedMessage {
  kind: "revoke";
  whatsappId: string;
  originalId: string;
  from: WhatsappUser;
  /** Unix milliseconds. */
  at: number;
}

/** A message the business sent with the WhatsApp Business app or a companion device (coexistence only). */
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

/** Meta reviewed a template: its event word (`APPROVED`, `REJECTED`, `PAUSED`, …) and reason. */
export interface TemplateStatus {
  kind: "templateStatus";
  /** Meta's template id, as digits. */
  metaId: string;
  event: string;
  /** Meta's reason, such as `INVALID_FORMAT`; `null` for none or `NONE`. */
  reason: string | null;
}

/** Meta moved a template to another category, or warns that it will (`previousCategory` is `null`). */
export interface TemplateCategory {
  kind: "templateCategory";
  metaId: string;
  previousCategory: string | null;
  category: string;
}

/**
 * Meta's news about the number or its account: business-started messages
 * restricted until a time (`null`: until Meta lifts it) or no longer, the
 * account disabled or reinstated, a new messaging limit.
 */
export type NumberEvent =
  | { kind: "restricted"; until: number | null }
  | { kind: "unrestricted" }
  | { kind: "disabled" }
  | { kind: "reinstated" }
  | { kind: "messagingLimit"; limit: string };

/** The customer removed underthing from their account, in Meta's words when Meta gave them. */
export interface PartnerRemoved {
  kind: "partnerRemoved";
  /** Such as `ACCOUNT_DISCONNECTED` or `PRIMARY_INACTIVITY`. */
  reason: string | null;
  initiatedBy: "USER" | "SYSTEM" | null;
}

/** A coexistence number left the platform (`offboarded`) or came back to it (`reconnected`). */
export interface AccountLifecycle {
  kind: "accountOffboarded" | "accountReconnected";
}

/** Meta refused the connection's token on a call underthing made: the connection is failed until signup runs again. */
export interface TokenRefused {
  kind: "tokenRefused";
  code: number | null;
  message: string;
}

/** One message of the chat history a coexistence customer shared. */
export interface HistoryMessage extends MessageContent {
  whatsappId: string;
  /** Sent by the business (`true`) or by the user. */
  fromBusiness: boolean;
  /** When the recipient's device received it, Unix milliseconds. */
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
  to: WhatsappUser;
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
  contractVersion: number;
  /** The product's own id for its customer (for mirana, the organization's). */
  customerId: string;
  events: ChannelEvent[];
}

/** Whether the product stored the delivery; anything but `ok` makes Meta retry the call. */
export type DeliveryResult = { ok: true } | { ok: false; reason: string };

/**
 * What a product's Worker exports for underthing to call, through
 * underthing's service binding to it. It stores what it is handed and
 * returns; the work that follows runs later, on the product's own time.
 * A kind it does not know is ignored, not refused.
 */
export interface ChannelProduct {
  deliverWhatsappEvents(delivery: Delivery): Promise<DeliveryResult>;
}

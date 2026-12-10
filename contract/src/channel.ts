import type { WhatsappUser } from "./events.ts";

// What a product calls underthing for: everything that touches Meta (mirana's
// ADR-0019). The product is named by its service binding's `props`, never by
// an argument; `customerId` is the product's own id for its customer. A token
// never leaves underthing: no result carries one.

/** A new number used only through the Cloud API, or the customer's WhatsApp Business app number kept in use beside it. */
export type ConnectionMode = "cloudApi" | "coexistence";

/** Meta's error, as it explains a refusal. */
export interface MetaError {
  code: number | null;
  message: string;
}

export type MetaRefusal = { ok: false; reason: "metaRefused"; metaError: MetaError };

/**
 * Meta's answer never came, or could not be read (a timeout, a malformed
 * answer): the message may or may not have gone out. A product must not send
 * it again as if refused. Since contract 1.1; a channel before it threw.
 */
export type OutcomeUnknown = { ok: false; reason: "outcomeUnknown" };

/** The customer has no connection (`notConnected`), or it is `failed` or `offboarded` (`connectionFailed`; see `Connection.state`). */
export type NotConnected = { ok: false; reason: "notConnected" | "connectionFailed" };

/** Whom a message goes to: their phone number (E.164), or Meta's business-scoped user id when there is no number. */
export type Recipient = { phone: string } | { userId: string };

export interface Connection {
  mode: ConnectionMode;
  phoneNumberId: string;
  businessAccountId: string;
  /** As Meta formats it, such as `+54 9 351 555-0100`. */
  displayNumber: string;
  /** Meta's messaging limit, such as `TIER_250`; `null` when Meta gave none. */
  messagingLimit: string | null;
  /**
   * `failed`: Meta refused its token (`tokenRefused`) or underthing was removed
   * (`partnerRemoved`): signup runs again. `offboarded`: a coexistence number
   * left the platform (`accountOffboarded`), until it reconnects.
   */
  state: "connected" | "failed" | "offboarded";
  /** Meta's message for a failure; `null` otherwise. */
  failureReason: string | null;
  /** Unix milliseconds. */
  connectedAt: number;
}

/** What the product's page launches Meta's Embedded Signup with. */
export interface SignupLaunch {
  appId: string;
  configurationId: string;
}

/** What the signup popup gave the product's page. */
export interface SignupFinish {
  mode: ConnectionMode;
  /** The exchangeable code. */
  code: string;
  businessAccountId: string;
  /** The number Embedded Signup returned; coexistence's finish event names none, and underthing reads it from the account. */
  phoneNumberId: string | null;
}

export type SignupResult =
  | { ok: true; connection: Connection }
  | MetaRefusal
  | {
      ok: false;
      /**
       * The account has no such number, or the number or account is another
       * customer's; or (`invalidFinish`, since contract 1.1) the finish is
       * malformed, such as an empty code or a non-numeric id.
       */
      reason: "numberNotInAccount" | "numberTaken" | "accountTaken" | "invalidFinish";
    };

export interface TemplateMessage {
  to: Recipient;
  templateName: string;
  languageCode: string;
  /** The value of each named variable the template's body uses. */
  parameters?: { name: string; value: string }[];
  /** The payload of each quick-reply button that carries one, by its place among the template's buttons. */
  buttonPayloads?: { index: number; payload: string }[];
}

/** Meta's id for the message, and the recipient as Meta names them, as their replies will come. */
export type SendResult =
  | { ok: true; messageId: string; recipient: WhatsappUser | null }
  | MetaRefusal
  | NotConnected
  | OutcomeUnknown;

/** A template body to submit for review, with Meta's example for each of its variables. */
export interface TemplateDraft {
  /** The name at Meta: lowercase letters, digits and underscores. */
  name: string;
  languageCode: string;
  body: string;
  examples: { name: string; example: string }[];
  /** Its quick-reply buttons' labels, in order. */
  buttons: readonly string[];
}

/**
 * A message's media as Meta streams it, all of it or the byte range asked for.
 * `body` is a byte stream, as RPC requires: a fake must build it with
 * `type: "bytes"` or take it from a `Response`.
 */
export type MediaResult =
  | {
      ok: true;
      mimeType: string;
      body: ReadableStream<Uint8Array>;
      partial: boolean;
      length: string | null;
      acceptRanges: string | null;
      contentRange: string | null;
    }
  | MetaRefusal
  | NotConnected;

/**
 * The channel's entrypoint, reached through the product's service binding
 * to underthing's Worker.
 */
export interface WhatsappChannel {
  /** What the browser launches signup with, or `null` while underthing misses a setting. */
  signupLaunch(): Promise<SignupLaunch | null>;
  /**
   * Finishes Embedded Signup: exchanges the code, checks the number is on the
   * account, registers it (a new number only), subscribes the app to the
   * account, and for coexistence starts the contacts and history sync, which
   * Meta allows once and only in the 24 hours after signup.
   */
  finishSignup(customerId: string, finish: SignupFinish): Promise<SignupResult>;
  /** The customer's connection, or `null` when it has none. */
  connection(customerId: string): Promise<Connection | null>;
  /**
   * Forgets the customer's connection and its token on underthing's side; the
   * number's PIN is kept, so the same number can register again. A coexistence
   * number cannot be deregistered through the API: it stays on the platform
   * until the customer leaves from the WhatsApp Business app.
   */
  disconnect(customerId: string): Promise<{ ok: true }>;
  /** Sends an approved template. */
  sendTemplate(customerId: string, message: TemplateMessage): Promise<SendResult>;
  /** Sends free text, which Meta accepts only inside the customer service window. */
  sendText(customerId: string, message: { to: Recipient; text: string }): Promise<SendResult>;
  /** Marks `messageId` and every earlier message read, and shows the business typing. */
  showTyping(
    customerId: string,
    messageId: string,
  ): Promise<{ ok: true } | MetaRefusal | NotConnected>;
  /** Streams a message's media, all of it or the byte `range` (`bytes=0-1023`). */
  openMedia(customerId: string, mediaId: string, range: string | null): Promise<MediaResult>;
  /** Submits a utility template for Meta's review. */
  createTemplate(
    customerId: string,
    draft: TemplateDraft,
  ): Promise<{ ok: true; templateId: string; status: string } | MetaRefusal | NotConnected>;
  /** Meta's current verdict on a template, in Meta's words (`PENDING`, `APPROVED`, …). */
  readTemplate(
    customerId: string,
    templateId: string,
  ): Promise<
    { ok: true; status: string; rejectedReason: string | null } | MetaRefusal | NotConnected
  >;
  /** The names of every template on the customer's account, in every language. */
  templateNames(
    customerId: string,
  ): Promise<{ ok: true; names: string[] } | MetaRefusal | NotConnected>;
}

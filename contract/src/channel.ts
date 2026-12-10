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

/** The customer has no connection, or its token was refused or it was left: signup runs again. */
export type NotConnected = { ok: false; reason: "notConnected" | "connectionFailed" };

export interface Connection {
  mode: ConnectionMode;
  phoneNumberId: string;
  businessAccountId: string;
  /** As Meta formats it, such as `+54 9 351 555-0100`. */
  displayNumber: string;
  /** Meta's messaging limit, such as `TIER_250`; `null` when Meta gave none. */
  messagingLimit: string | null;
  /** `failed`: Meta refused its token, or the customer removed underthing. */
  state: "connected" | "failed";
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
      /** The account has no such number, or the number or account is another customer's. */
      reason: "numberNotOnAccount" | "numberTaken" | "accountTaken";
    };

export interface TemplateMessage {
  /** E.164. */
  to: string;
  templateName: string;
  languageCode: string;
  /** The value of each named variable the template's body uses. */
  parameters?: { name: string; value: string }[];
  /** The payload of each quick-reply button that carries one, by its place among the template's buttons. */
  buttonPayloads?: { index: number; payload: string }[];
}

/** Meta's id for the message, and its WhatsApp id for the recipient, the number its replies come from. */
export type SendResult =
  | { ok: true; messageId: string; waId: string | null }
  | MetaRefusal
  | NotConnected;

/** A template body to submit for review, with Meta's example for each of its variables. */
export interface TemplateDraft {
  /** The name at Meta: lowercase letters, digits and underscores. */
  name: string;
  languageCode: string;
  body: string;
  examples: { param_name: string; example: string }[];
  /** Its quick-reply buttons' labels, in order. */
  buttons: readonly string[];
}

/** A message's media as Meta streams it, all of it or the byte range asked for. */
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
  /** Forgets the customer's connection and its token. A coexistence customer leaves from the WhatsApp Business app instead. */
  disconnect(customerId: string): Promise<{ ok: true }>;
  /** Sends an approved template. */
  sendTemplate(customerId: string, message: TemplateMessage): Promise<SendResult>;
  /** Sends free text, which Meta accepts only inside the customer service window. */
  sendText(customerId: string, message: { to: string; text: string }): Promise<SendResult>;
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

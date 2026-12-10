import { DurableObject } from "cloudflare:workers";
import type {
  ChannelEvent,
  Connection,
  ConnectionMode,
  MediaResult,
  MetaError,
  MetaRefusal,
  NotConnected,
  Recipient,
  SignupFinish,
  SignupResult,
  TemplateDraft,
  TemplateMessage,
} from "@underthing/contract";

import { cipherFor } from "./cipher.ts";
import type { Cipher } from "./cipher.ts";
import { directoryOf } from "./directory.ts";
import type { Customer } from "./directory.ts";
import { graphApi, refusesToken } from "./graph-api.ts";
import type { Answer, SyncType } from "./graph-api.ts";
import { errorClass, log } from "./log.ts";
import type { Route } from "./webhook-read.ts";
import { deliver } from "./products.ts";
import { secretOf } from "./secrets.ts";

// One customer's WhatsApp connection: one SQLite-backed object per product's
// customer, named by both. It holds the connection's sealed token and PIN, its
// mode, state, failure and `connectedAt`, makes every Graph API call made with
// its token, and delivers the events that come outside a webhook call
// (`tokenRefused`, and a removal Meta's deauthorize callback tells of),
// retrying them from its alarm, as it retries a coexistence sync Meta did not
// take. Why an object per connection: a signup awaits Meta between its check
// and its write, so its changes are serialized in one place; its token is
// opened once and kept in memory; its own alarm retries its own deliveries; and
// no customer's failure or load reaches another's. Content never passes
// through storage: only ids, sealed secrets, Meta's error words and the
// content-free events above.

/** A coexistence number's syncs, asked for at signup: its contacts, then its history. */
const syncTypes = ["smb_app_state_sync", "history"] as const;

/** Meta's codes for a sync it will not take whatever the retry: asked already, or past its window. */
const finalSyncCodes = new Set([2593107, 2593108]);

/** How long a coexistence number's contacts and history may be asked for after signup. */
const syncWindowMs = 24 * 60 * 60_000;
/** How long an event outside a webhook call is retried, as Meta retries a webhook call. */
const outboxWindowMs = 7 * 24 * 60 * 60_000;

function backoffMs(attempts: number) {
  return Math.min(30_000 * 2 ** attempts, 60 * 60_000);
}

/** A two-step verification PIN of 6 digits, for registering a number. */
function newPin() {
  const [value = 0] = crypto.getRandomValues(new Uint32Array(1));
  return String(value % 1_000_000).padStart(6, "0");
}

interface ConnectionRow {
  mode: ConnectionMode;
  phone_number_id: string;
  business_account_id: string;
  display_number: string;
  messaging_limit: string | null;
  state: Connection["state"];
  failure_reason: string | null;
  connected_at: number;
  signup_began_at: number;
  access_token: string | null;
  meta_user_id: string | null;
  [column: string]: SqlStorageValue;
}

const digits = /^\d+$/;

/** Whether `finish` is what the signup popup gives, checked, since it comes from the product's browser. */
function isSignupFinish(finish: SignupFinish): boolean {
  return (
    typeof finish === "object" &&
    finish !== null &&
    (finish.mode === "cloudApi" || finish.mode === "coexistence") &&
    typeof finish.code === "string" &&
    finish.code.length > 0 &&
    typeof finish.businessAccountId === "string" &&
    digits.test(finish.businessAccountId) &&
    (finish.phoneNumberId === null ||
      (typeof finish.phoneNumberId === "string" && digits.test(finish.phoneNumberId))) &&
    (finish.mode === "coexistence" || finish.phoneNumberId !== null)
  );
}

export class WhatsappConnection extends DurableObject {
  readonly #sql: SqlStorage;
  /** The current token, opened from its sealed copy, which says which it is. */
  #cachedToken: { sealed: string; token: string } | null = null;
  /** The last change queued: changes run one at a time (`#oneAtATime`). */
  #changeQueueTail: Promise<unknown> = Promise.resolve();

  constructor(ctx: DurableObjectState, env: Cloudflare.Env) {
    super(ctx, env);
    this.#sql = ctx.storage.sql;
    this.#sql.exec(`
      CREATE TABLE IF NOT EXISTS customer (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        product TEXT NOT NULL,
        customer_id TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS connection (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        mode TEXT NOT NULL,
        phone_number_id TEXT NOT NULL,
        business_account_id TEXT NOT NULL,
        display_number TEXT NOT NULL,
        messaging_limit TEXT,
        state TEXT NOT NULL,
        failure_reason TEXT,
        connected_at INTEGER NOT NULL,
        -- When the signup that made it began: account events from before it are an earlier connection's.
        signup_began_at INTEGER NOT NULL,
        access_token TEXT,
        meta_user_id TEXT
      );
      -- Each number's PIN, kept after a disconnect: registering it again needs the same one.
      CREATE TABLE IF NOT EXISTS pin (
        phone_number_id TEXT PRIMARY KEY,
        sealed TEXT NOT NULL
      );
      -- Events outside a webhook call, until the product stores them.
      CREATE TABLE IF NOT EXISTS outbox (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        event TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        next_at INTEGER NOT NULL
      );
      -- A coexistence sync Meta did not take yet, for the connection of connected_at.
      CREATE TABLE IF NOT EXISTS pending_sync (
        sync_type TEXT PRIMARY KEY,
        connected_at INTEGER NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        next_at INTEGER NOT NULL
      );
    `);
  }

  // ---- Whose connection this is ------------------------------------------

  /** Records the customer on the first call, and refuses another's: the object's name is both. */
  #bind(customer: Customer) {
    const row = this.#sql
      .exec<{ product: string; customer_id: string }>("SELECT product, customer_id FROM customer")
      .toArray()[0];
    if (!row) {
      this.#sql.exec(
        "INSERT INTO customer (id, product, customer_id) VALUES (1, ?, ?)",
        customer.product,
        customer.customerId,
      );
    } else if (row.product !== customer.product || row.customer_id !== customer.customerId) {
      throw new Error("A connection's object was called for another customer");
    }
  }

  #customer(): Customer | null {
    const row = this.#sql
      .exec<{ product: string; customer_id: string }>("SELECT product, customer_id FROM customer")
      .toArray()[0];
    return row ? { product: row.product, customerId: row.customer_id } : null;
  }

  #row(): ConnectionRow | null {
    return this.#sql.exec<ConnectionRow>("SELECT * FROM connection").toArray()[0] ?? null;
  }

  async #cipher(customer: Customer): Promise<Cipher> {
    return cipherFor(
      await secretOf(this.env.CHANNEL_ENCRYPTION_KEY, "CHANNEL_ENCRYPTION_KEY"),
      customer,
    );
  }

  /** Runs `change` after the connection's earlier changes, so a signup and a disconnect never interleave. */
  #oneAtATime<T>(change: () => Promise<T>): Promise<T> {
    const run = this.#changeQueueTail.then(change, change);
    this.#changeQueueTail = run.catch(() => undefined);
    return run;
  }

  // ---- Reading -----------------------------------------------------------

  /** What the product sees of the connection: never its token or PIN. */
  connection(customer: Customer): Connection | null {
    this.#bind(customer);
    const row = this.#row();
    return row && this.#shown(row);
  }

  #shown(row: ConnectionRow): Connection {
    return {
      mode: row.mode,
      phoneNumberId: row.phone_number_id,
      businessAccountId: row.business_account_id,
      displayNumber: row.display_number,
      messagingLimit: row.messaging_limit,
      state: row.state,
      failureReason: row.failure_reason,
      connectedAt: row.connected_at,
    };
  }

  // ---- Signup ------------------------------------------------------------

  finishSignup(customer: Customer, finish: SignupFinish): Promise<SignupResult> {
    this.#bind(customer);
    if (!isSignupFinish(finish)) {
      return Promise.resolve({ ok: false, reason: "invalidFinish" });
    }
    return this.#oneAtATime(() => this.#finishSignup(customer, finish));
  }

  async #finishSignup(customer: Customer, finish: SignupFinish): Promise<SignupResult> {
    // Before Meta is first called: an account event Meta times after this is the new connection's.
    const signupBeganAt = Date.now();
    const appId = this.env.META_APP_ID;
    if (!appId) {
      throw new Error("The signup settings are incomplete: check signupLaunch() first");
    }
    const appSecret = await secretOf(this.env.META_APP_SECRET, "META_APP_SECRET");
    const cipher = await this.#cipher(customer);
    const directory = directoryOf(this.env);
    const { businessAccountId } = finish;
    const free = await directory.check({
      ...customer,
      businessAccountId,
      phoneNumberId: finish.phoneNumberId,
    });
    if (!free.ok) {
      return free;
    }
    const onboarded = await this.#onboard(appId, appSecret, finish);
    if (!onboarded.ok) {
      return onboarded;
    }
    const { token, phoneNumberId, metaUserId } = onboarded;
    const previous = this.#row();
    const claimed = await directory.claim({
      ...customer,
      phoneNumberId,
      businessAccountId,
      metaUserId,
    });
    if (!claimed.ok) {
      return claimed;
    }
    let sealedToken: string;
    try {
      const joined = await this.#joinNumber(cipher, token, phoneNumberId, finish);
      if (!joined.ok) {
        await this.#restoreDirectoryMapping(directory, customer, previous);
        return joined;
      }
      sealedToken = await cipher.seal(token, "accessToken");
      this.#storeConnection(finish, onboarded, sealedToken, signupBeganAt);
    } catch (error) {
      await this.#restoreDirectoryMapping(directory, customer, previous);
      throw error;
    }
    this.#cachedToken = { sealed: sealedToken, token };
    if (finish.mode === "coexistence") {
      // The alarm first, so a restart during Meta's calls still wakes the stored syncs.
      await this.#scheduleAlarm();
      await this.#retrySyncs();
      await this.#scheduleAlarm();
    }
    const row = this.#row();
    if (!row) {
      throw new Error("The connection was not stored");
    }
    return { ok: true, connection: this.#shown(row) };
  }

  /** Meta's side of signup before anything is stored: the token, its number, the number's limit and the token's user. */
  async #onboard(appId: string, appSecret: string, finish: SignupFinish) {
    const exchanged = await graphApi.exchangeCode(appId, appSecret, finish.code);
    if (!exchanged.ok) {
      return exchanged;
    }
    const { token } = exchanged;
    const found = await this.#numberOnAccount(token, finish);
    if (!found.ok) {
      return found;
    }
    const { phoneNumberId, displayNumber } = found.body;
    const limit = await graphApi.messagingLimit(token, phoneNumberId);
    if (!limit.ok) {
      return limit;
    }
    const metaUserId = await graphApi.tokenUser(appId, appSecret, token).catch(() => null);
    if (metaUserId === null) {
      // Meta's deauthorize callback will not find this connection: its removal arrives by webhook only.
      log.warn("connection", "Meta did not say whose token the signup gave", { phoneNumberId });
    }
    return {
      ok: true as const,
      token,
      phoneNumberId,
      displayNumber,
      messagingLimit: limit.body,
      metaUserId,
    };
  }

  /** Registers a Cloud API number with its PIN, then subscribes the app to the account. */
  async #joinNumber(
    cipher: Cipher,
    token: string,
    phoneNumberId: string,
    finish: SignupFinish,
  ): Promise<Answer> {
    if (finish.mode === "coexistence") {
      // A coexistence number is registered already, by the WhatsApp Business app.
      return graphApi.subscribeApp(token, finish.businessAccountId);
    }
    const pin = await this.#pinFor(cipher, phoneNumberId);
    // Kept before Meta sets it: a registration that works and a subscription that does not
    // leave the number with this PIN, which registering it again needs.
    this.#sql.exec(
      "INSERT OR REPLACE INTO pin (phone_number_id, sealed) VALUES (?, ?)",
      phoneNumberId,
      await cipher.seal(pin, "pin"),
    );
    const registered = await graphApi.register(token, phoneNumberId, pin);
    return registered.ok ? graphApi.subscribeApp(token, finish.businessAccountId) : registered;
  }

  /** Replaces the stored connection with the new one, and for coexistence the syncs it asks Meta for. */
  #storeConnection(
    finish: SignupFinish,
    number: {
      phoneNumberId: string;
      displayNumber: string;
      messagingLimit: string | null;
      metaUserId: string | null;
    },
    sealedToken: string,
    signupBeganAt: number,
  ) {
    const connectedAt = Date.now();
    this.ctx.storage.transactionSync(() => {
      this.#sql.exec("DELETE FROM connection");
      this.#sql.exec("DELETE FROM pending_sync");
      // Every account event still waiting is about the connection this one replaces.
      this.#sql.exec(
        `DELETE FROM outbox WHERE json_extract(event, '$.kind') IN (${[...accountKinds].map(() => "?").join(", ")})`,
        ...accountKinds,
      );
      this.#sql.exec(
        `INSERT INTO connection (id, mode, phone_number_id, business_account_id, display_number,
           messaging_limit, state, failure_reason, connected_at, signup_began_at, access_token,
           meta_user_id)
         VALUES (1, ?, ?, ?, ?, ?, 'connected', NULL, ?, ?, ?, ?)`,
        finish.mode,
        number.phoneNumberId,
        finish.businessAccountId,
        number.displayNumber,
        number.messagingLimit,
        connectedAt,
        signupBeganAt,
        sealedToken,
        number.metaUserId,
      );
      if (finish.mode === "coexistence") {
        // Kept with the connection, so a restart before Meta takes them still asks.
        for (const syncType of syncTypes) {
          this.#sql.exec(
            "INSERT INTO pending_sync (sync_type, connected_at, attempts, next_at) VALUES (?, ?, 0, ?)",
            syncType,
            connectedAt,
            connectedAt,
          );
        }
      }
    });
  }

  /** Maps the customer's earlier number again, or none; logged when another customer took it meanwhile. */
  async #restoreDirectoryMapping(
    directory: ReturnType<typeof directoryOf>,
    customer: Customer,
    previous: ConnectionRow | null,
  ) {
    try {
      const restored = previous
        ? await directory.claim({
            ...customer,
            phoneNumberId: previous.phone_number_id,
            businessAccountId: previous.business_account_id,
            metaUserId: previous.meta_user_id,
          })
        : (await directory.release(customer), { ok: true as const });
      if (!restored.ok) {
        log.error("connection", "the earlier number could not be mapped again", {
          product: customer.product,
          customerId: customer.customerId,
          reason: restored.reason,
        });
      }
    } catch {
      log.error("connection", "the directory could not be restored", {
        product: customer.product,
        customerId: customer.customerId,
      });
    }
  }

  /**
   * The number on the account: the one signup named, checked against the
   * account's own list, or for coexistence, which names none, the account's
   * WhatsApp Business app number (Meta lists the latest onboarded first).
   */
  async #numberOnAccount(
    token: string,
    finish: SignupFinish,
  ): Promise<
    | Answer<{ phoneNumberId: string; displayNumber: string }>
    | { ok: false; reason: "numberNotInAccount" }
  > {
    const listed = await graphApi.accountNumbers(token, finish.businessAccountId);
    if (!listed.ok) {
      return listed;
    }
    const numbers = listed.body;
    const number =
      finish.phoneNumberId !== null
        ? numbers.find((one) => one.phoneNumberId === finish.phoneNumberId)
        : (numbers.find((one) => one.onBusinessApp === true) ??
          (numbers.length === 1 ? numbers[0] : undefined));
    return number
      ? {
          ok: true,
          body: { phoneNumberId: number.phoneNumberId, displayNumber: number.displayNumber },
        }
      : { ok: false, reason: "numberNotInAccount" };
  }

  /** The PIN the number was registered with before, since Meta asks for it again; a new one otherwise. */
  async #pinFor(cipher: Cipher, phoneNumberId: string) {
    const sealed = this.#sql
      .exec<{ sealed: string }>("SELECT sealed FROM pin WHERE phone_number_id = ?", phoneNumberId)
      .toArray()[0]?.sealed;
    if (sealed) {
      try {
        return await cipher.open(sealed, "pin");
      } catch {
        log.error("connection", "a sealed PIN did not open", { phoneNumberId });
      }
    }
    return newPin();
  }

  /**
   * Asks Meta for one of a coexistence number's syncs: `done` when Meta took
   * it, `stop` when Meta says it never will (already asked, or out of its
   * window), `retry` otherwise.
   */
  async #trySync(
    opened: { token: string; sealed: string },
    phoneNumberId: string,
    syncType: SyncType,
  ): Promise<"done" | "stop" | "retry"> {
    try {
      const answer = await this.#withToken(opened, () =>
        graphApi.requestSync(opened.token, phoneNumberId, syncType),
      );
      if (answer.ok) {
        return "done";
      }
      log.warn("connection", "Meta refused a coexistence sync", {
        phoneNumberId,
        syncType,
        code: answer.metaError.code,
      });
      return finalSyncCodes.has(answer.metaError.code ?? -1) ? "stop" : "retry";
    } catch (error) {
      log.warn("connection", "a coexistence sync failed", {
        phoneNumberId,
        syncType,
        error: errorClass(error),
      });
      return "retry";
    }
  }

  // ---- Disconnecting and Meta's news ---------------------------------------

  /** Forgets the connection and its token, and the directory its number; the PIN is kept. */
  disconnect(customer: Customer): Promise<{ ok: true }> {
    this.#bind(customer);
    return this.#oneAtATime(async () => {
      await directoryOf(this.env).release(customer);
      this.#cachedToken = null;
      this.ctx.storage.transactionSync(() => {
        this.#sql.exec("DELETE FROM connection");
        this.#sql.exec("DELETE FROM pending_sync");
      });
      return { ok: true } as const;
    });
  }

  /**
   * What a webhook call's events change in the connection, before they are
   * delivered: a removal fails it and drops its token, an offboarding holds it
   * until it reconnects, and a new limit is kept. Returns when the current
   * connection's signup began, or `null` with none: the webhook drops the
   * account events from before it (`predatesSignup`).
   */
  noteEvents(
    customer: Customer,
    connectionChanges: { route: Route; events: ConnectionEvent[] }[],
  ): Promise<number | null> {
    this.#bind(customer);
    return this.#oneAtATime(async () => {
      for (const { route, events } of connectionChanges) {
        this.#note(route, events);
      }
      return this.#row()?.signup_began_at ?? null;
    });
  }

  /** One change's events, only for the connection the change was about: a signup may have replaced it. */
  #note(route: Route, events: ConnectionEvent[]) {
    const row = this.#row();
    const ours =
      row !== null &&
      ("number" in route
        ? route.number === row.phone_number_id
        : route.account === row.business_account_id);
    if (!ours) {
      return;
    }
    for (const event of events) {
      if (predatesSignup(event, row.signup_began_at)) {
        continue;
      }
      switch (event.kind) {
        case "partnerRemoved":
          this.#fail(event.reason);
          break;
        case "accountOffboarded":
          // Only a coexistence number leaves the platform this way.
          this.#sql.exec(
            "UPDATE connection SET state = 'offboarded' WHERE state = 'connected' AND mode = 'coexistence'",
          );
          break;
        case "accountReconnected":
          this.#sql.exec(
            "UPDATE connection SET state = 'connected' WHERE state = 'offboarded' AND access_token IS NOT NULL",
          );
          break;
        case "messagingLimit":
          this.#sql.exec("UPDATE connection SET messaging_limit = ?", event.limit);
          break;
      }
    }
  }

  /**
   * Meta's deauthorize callback: the business removed underthing's app. The
   * connection fails, its token is dropped, and the product is told, from the
   * outbox, since no webhook call carries it.
   */
  removedByDeauthorize(customer: Customer, metaUserId: string, issuedAt: number): Promise<void> {
    this.#bind(customer);
    return this.#oneAtATime(async () => {
      const row = this.#row();
      const ours =
        row !== null &&
        row.meta_user_id === metaUserId &&
        // Meta signs in whole seconds: a connection made in the second it signed is kept.
        issuedAt > row.connected_at;
      if (!ours || row.access_token === null) {
        // Told already: the alarm is set again, in case setting it failed the first time.
        await this.#scheduleAlarm();
        return;
      }
      // Failing and keeping the event happen together: no await between them.
      this.#fail(null);
      await this.#enqueue({
        kind: "partnerRemoved",
        reason: null,
        initiatedBy: "USER",
        at: issuedAt,
      });
    });
  }

  /** The connection can no longer send: Meta's words, or `null` when there are none. */
  #fail(reason: string | null) {
    this.#cachedToken = null;
    this.ctx.storage.transactionSync(() => {
      this.#sql.exec(
        "UPDATE connection SET state = 'failed', failure_reason = ?, access_token = NULL",
        reason,
      );
      this.#sql.exec("DELETE FROM pending_sync");
    });
  }

  // ---- Calls made with the token -------------------------------------------

  /** The current token and the connection, or why the customer cannot send. */
  async #sending(
    customer: Customer,
  ): Promise<{ token: string; sealed: string; row: ConnectionRow } | NotConnected> {
    this.#bind(customer);
    const row = this.#row();
    if (!row) {
      return { ok: false, reason: "notConnected" };
    }
    if (row.state !== "connected" || row.access_token === null) {
      return { ok: false, reason: "connectionFailed" };
    }
    const sealed = row.access_token;
    if (this.#cachedToken?.sealed === sealed) {
      return { token: this.#cachedToken.token, sealed, row };
    }
    const cipher = await this.#cipher(customer);
    const token = await cipher.open(sealed, "accessToken");
    // Kept only while still the connection's: a signup or a failure may have run meanwhile.
    if (this.#row()?.access_token === sealed) {
      this.#cachedToken = { sealed, token };
    }
    return { token, sealed, row };
  }

  /**
   * Runs a Graph API call made with `token`; when Meta refuses the token
   * itself and it is still the connection's, the connection fails with Meta's
   * words and the product is told (`tokenRefused`). A refusal of an earlier
   * token, answered late, changes nothing.
   */
  async #withToken<T extends { ok: boolean; metaError?: MetaRefusal["metaError"] }>(
    { sealed }: { sealed: string },
    work: () => Promise<T>,
  ): Promise<T> {
    const answer = await work();
    if (!answer.ok && answer.metaError && refusesToken(answer.metaError)) {
      await this.#tokenRefused(sealed, answer.metaError);
    }
    return answer;
  }

  /** Fails the connection when `sealed`, the token Meta refused, is still its token. */
  async #tokenRefused(sealed: string, error: MetaError) {
    const row = this.#row();
    if (!row || row.access_token !== sealed) {
      return;
    }
    this.#fail(error.message);
    await this.#enqueue({
      kind: "tokenRefused",
      phoneNumberId: row.phone_number_id,
      connectedAt: row.connected_at,
      code: error.code,
      message: error.message,
    });
  }

  async sendTemplate(customer: Customer, message: TemplateMessage) {
    const sending = await this.#sending(customer);
    if (!("token" in sending)) {
      return sending;
    }
    const { token, row } = sending;
    return this.#withToken(sending, () =>
      graphApi.sendTemplate(token, row.phone_number_id, message),
    );
  }

  async sendText(customer: Customer, message: { to: Recipient; text: string }) {
    const sending = await this.#sending(customer);
    if (!("token" in sending)) {
      return sending;
    }
    const { token, row } = sending;
    return this.#withToken(sending, () =>
      graphApi.sendText(token, row.phone_number_id, message.to, message.text),
    );
  }

  async showTyping(customer: Customer, messageId: string) {
    const sending = await this.#sending(customer);
    if (!("token" in sending)) {
      return sending;
    }
    const { token, row } = sending;
    const answer = await this.#withToken(sending, () =>
      graphApi.showTyping(token, row.phone_number_id, messageId),
    );
    return answer.ok ? ({ ok: true } as const) : answer;
  }

  async openMedia(customer: Customer, mediaId: string, range: string | null): Promise<MediaResult> {
    const sending = await this.#sending(customer);
    if (!("token" in sending)) {
      return sending;
    }
    const { token } = sending;
    const answer = await this.#withToken(sending, () =>
      graphApi.openMedia(token, sending.row.phone_number_id, mediaId, range),
    );
    return answer.ok ? { ok: true, ...answer.body } : answer;
  }

  async createTemplate(customer: Customer, draft: TemplateDraft) {
    const sending = await this.#sending(customer);
    if (!("token" in sending)) {
      return sending;
    }
    const { token, row } = sending;
    return this.#withToken(sending, () =>
      graphApi.createTemplate(token, row.business_account_id, draft),
    );
  }

  async readTemplate(customer: Customer, templateId: string) {
    const sending = await this.#sending(customer);
    if (!("token" in sending)) {
      return sending;
    }
    const { token } = sending;
    return this.#withToken(sending, () => graphApi.readTemplate(token, templateId));
  }

  async templateNames(customer: Customer) {
    const sending = await this.#sending(customer);
    if (!("token" in sending)) {
      return sending;
    }
    const { token, row } = sending;
    return this.#withToken(sending, () => graphApi.templateNames(token, row.business_account_id));
  }

  // ---- Retries from the alarm ----------------------------------------------

  /** Keeps an event outside a webhook call, and delivers it from the alarm, now. */
  async #enqueue(event: ChannelEvent) {
    const now = Date.now();
    this.#sql.exec(
      "INSERT INTO outbox (event, created_at, next_at) VALUES (?, ?, ?)",
      JSON.stringify(event),
      now,
      now,
    );
    await this.#scheduleAlarm();
  }

  async #scheduleAlarm() {
    const next = this.#sql
      .exec<{
        next_at: number | null;
      }>(
        // The outbox delivers in order, so only its first row's time counts.
        `SELECT MIN(next_at) AS next_at FROM (
           SELECT next_at FROM (SELECT next_at FROM outbox ORDER BY id LIMIT 1)
           UNION ALL SELECT next_at FROM pending_sync)`,
      )
      .toArray()[0]?.next_at;
    if (next === null || next === undefined) {
      await this.ctx.storage.deleteAlarm();
    } else {
      await this.ctx.storage.setAlarm(next);
    }
  }

  override async alarm() {
    try {
      await this.#oneAtATime(async () => {
        await this.#deliverOutbox();
        await this.#retrySyncs();
      });
    } catch (error) {
      log.error("connection", "the alarm failed", { error: errorClass(error) });
    } finally {
      // Always set again, so a throw never leaves the outbox without its alarm.
      await this.#scheduleAlarm();
    }
  }

  /** Delivers the outbox in order; the first the product does not store waits, and the rest behind it. */
  async #deliverOutbox() {
    const customer = this.#customer();
    if (!customer) {
      return;
    }
    const now = Date.now();
    const rows = this.#sql
      .exec<{
        id: number;
        event: string;
        created_at: number;
        attempts: number;
        next_at: number;
      }>("SELECT id, event, created_at, attempts, next_at FROM outbox ORDER BY id")
      .toArray();
    for (const row of rows) {
      if (row.next_at > now) {
        return;
      }
      // oxlint-disable-next-line typescript/consistent-type-assertions -- the outbox holds only events this object wrote with JSON.stringify.
      const event = JSON.parse(row.event) as ChannelEvent;
      const result = await deliver(this.env, customer, [event]);
      if (result.ok) {
        this.#sql.exec("DELETE FROM outbox WHERE id = ?", row.id);
        continue;
      }
      if (now - row.created_at > outboxWindowMs) {
        log.error("connection", "gave up delivering an event outside a webhook call", {
          product: customer.product,
          customerId: customer.customerId,
          kind: event.kind,
        });
        this.#sql.exec("DELETE FROM outbox WHERE id = ?", row.id);
        continue;
      }
      this.#sql.exec(
        "UPDATE outbox SET attempts = attempts + 1, next_at = ? WHERE id = ?",
        now + backoffMs(row.attempts),
        row.id,
      );
      return;
    }
  }

  /** Asks again for each coexistence sync Meta did not take, while the 24 hours last. */
  async #retrySyncs() {
    const now = Date.now();
    const pending = this.#sql
      .exec<{
        sync_type: SyncType;
        connected_at: number;
        attempts: number;
        next_at: number;
      }>(
        "SELECT sync_type, connected_at, attempts, next_at FROM pending_sync ORDER BY sync_type DESC",
      )
      .toArray();
    const customer = this.#customer();
    for (const sync of pending) {
      if (sync.next_at > now) {
        continue;
      }
      if (now - sync.connected_at > syncWindowMs) {
        log.warn("connection", "a coexistence sync was not taken in its window", {
          syncType: sync.sync_type,
        });
        this.#sql.exec("DELETE FROM pending_sync WHERE sync_type = ?", sync.sync_type);
        continue;
      }
      // Its next attempt is set first, so a throw below waits its backoff rather than spinning.
      this.#sql.exec(
        "UPDATE pending_sync SET attempts = attempts + 1, next_at = ? WHERE sync_type = ?",
        now + backoffMs(sync.attempts),
        sync.sync_type,
      );
      const sending = customer ? await this.#sending(customer) : null;
      const current =
        sending && "token" in sending && sending.row.connected_at === sync.connected_at;
      if (!current) {
        this.#sql.exec("DELETE FROM pending_sync WHERE sync_type = ?", sync.sync_type);
        continue;
      }
      const outcome = await this.#trySync(sending, sending.row.phone_number_id, sync.sync_type);
      if (outcome !== "retry") {
        this.#sql.exec("DELETE FROM pending_sync WHERE sync_type = ?", sync.sync_type);
      }
    }
  }
}

/** The kinds of event that change the connection itself, noted before they are delivered (`noteEvents`). */
const connectionKinds = [
  "partnerRemoved",
  "accountOffboarded",
  "accountReconnected",
  "messagingLimit",
] as const;

export type ConnectionEvent = Extract<ChannelEvent, { kind: (typeof connectionKinds)[number] }>;

const isConnectionKind = new Set<string>(connectionKinds);

export function isConnectionEvent(event: ChannelEvent): event is ConnectionEvent {
  return isConnectionKind.has(event.kind);
}

/** The kinds of event Meta times by its entry (`EventTime`): the template, number and account events. */
const accountKinds = new Set<string>([
  "templateStatus",
  "templateCategory",
  "restricted",
  "unrestricted",
  "otherRestrictions",
  "disabled",
  "reinstated",
  "messagingLimit",
  "partnerRemoved",
  "accountOffboarded",
  "accountReconnected",
]);

/**
 * Whether `event` is an account event from before the signup that began at
 * `signupBeganAt`, so an earlier connection's. Meta's time is whole seconds,
 * so an event in the signup's own second is the new connection's.
 */
export function predatesSignup(event: ChannelEvent, signupBeganAt: number | null): boolean {
  if (signupBeganAt === null || !isAccountEvent(event)) {
    return false;
  }
  const at = "at" in event ? event.at : undefined;
  return at !== undefined && Math.floor(at / 1000) < Math.floor(signupBeganAt / 1000);
}

export function isAccountEvent(event: ChannelEvent): boolean {
  return accountKinds.has(event.kind);
}

export function connectionOf(env: Cloudflare.Env, customer: Customer) {
  return env.CONNECTIONS.get(
    env.CONNECTIONS.idFromName(JSON.stringify([customer.product, customer.customerId])),
  );
}

import { DurableObject } from "cloudflare:workers";

// The WhatsApp directory (mirana's ADR-0012, moved here by ADR-0019): the one
// object that maps each connected number, and the WhatsApp Business account
// it belongs to, to a product and that product's customer, so Meta's webhook
// finds whose events a change carries. It holds ids only. Each connection's
// object writes it as the customer connects and disconnects
// (`connection.ts`); the webhook reads it (`webhook.ts`).

export const directoryName = "whatsapp-directory";

export interface Customer {
  product: string;
  customerId: string;
}

export interface DirectoryEntry extends Customer {
  phoneNumberId: string;
  businessAccountId: string;
}

export type ClaimResult = { ok: true } | { ok: false; reason: "numberTaken" | "accountTaken" };

export class WhatsappDirectory extends DurableObject {
  readonly #sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Cloudflare.Env) {
    super(ctx, env);
    this.#sql = ctx.storage.sql;
    // One row per customer: it connects one number at a time.
    this.#sql.exec(`CREATE TABLE IF NOT EXISTS connected_number (
      product TEXT NOT NULL,
      customer_id TEXT NOT NULL,
      phone_number_id TEXT NOT NULL UNIQUE,
      business_account_id TEXT NOT NULL UNIQUE,
      -- Unused: kept so the release before issue #18, which writes and indexes it, still runs on a rollback.
      meta_user_id TEXT,
      PRIMARY KEY (product, customer_id)
    )`);
  }

  /** Whether the customer may claim the number and its account: refused while another customer, of any product, has either. */
  check(
    entry: Omit<DirectoryEntry, "phoneNumberId"> & { phoneNumberId: string | null },
  ): ClaimResult {
    if (
      entry.phoneNumberId !== null &&
      this.#takenByAnother("phone_number_id", entry.phoneNumberId, entry)
    ) {
      return { ok: false, reason: "numberTaken" };
    }
    if (this.#takenByAnother("business_account_id", entry.businessAccountId, entry)) {
      return { ok: false, reason: "accountTaken" };
    }
    return { ok: true };
  }

  /** Maps the number and its account to the customer, in place of the customer's earlier number; refused as `check` refuses. */
  claim(entry: DirectoryEntry): ClaimResult {
    const free = this.check(entry);
    if (!free.ok) {
      return free;
    }
    this.#sql.exec(
      `INSERT INTO connected_number (product, customer_id, phone_number_id, business_account_id)
       VALUES (?, ?, ?, ?)
       ON CONFLICT (product, customer_id) DO UPDATE SET
         phone_number_id = excluded.phone_number_id,
         business_account_id = excluded.business_account_id`,
      entry.product,
      entry.customerId,
      entry.phoneNumberId,
      entry.businessAccountId,
    );
    return { ok: true };
  }

  /** Forgets the customer's number: its events then reach no one. */
  release({ product, customerId }: Customer) {
    this.#sql.exec(
      "DELETE FROM connected_number WHERE product = ? AND customer_id = ?",
      product,
      customerId,
    );
  }

  /** The customer whose number this is, or `null`. */
  ownerOfNumber(phoneNumberId: string): Customer | null {
    return this.#ownerWhere("phone_number_id", phoneNumberId);
  }

  /** The customer whose account this is, or `null`. */
  ownerOfAccount(businessAccountId: string): Customer | null {
    return this.#ownerWhere("business_account_id", businessAccountId);
  }

  #takenByAnother(
    column: "phone_number_id" | "business_account_id",
    value: string,
    customer: Customer,
  ) {
    const owner = this.#ownerWhere(column, value);
    return (
      owner !== null &&
      (owner.product !== customer.product || owner.customerId !== customer.customerId)
    );
  }

  /** The customer holding `value`: both columns are unique, so one or none. */
  #ownerWhere(column: "phone_number_id" | "business_account_id", value: string): Customer | null {
    const row = this.#sql
      .exec<{ product: string; customer_id: string }>(
        `SELECT product, customer_id FROM connected_number WHERE ${column} = ?`,
        value,
      )
      .toArray()[0];
    return row ? { product: row.product, customerId: row.customer_id } : null;
  }
}

export function directoryOf(env: Cloudflare.Env) {
  return env.DIRECTORY.get(env.DIRECTORY.idFromName(directoryName));
}

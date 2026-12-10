import { DurableObject } from "cloudflare:workers";

// The WhatsApp directory (mirana's ADR-0012, moved here by ADR-0019): the one
// object that maps each connected number, and the WhatsApp Business account
// it belongs to, to a product and that product's customer, so Meta's webhook
// finds whose events a change carries. It holds ids only. Each connection's
// object writes it as the customer connects and disconnects
// (`connection.ts`); the webhook reads it (`webhook.ts`).

/** The name of the one directory object. */
export const directoryName = "whatsapp-directory";

/** A product's customer. */
export interface Customer {
  product: string;
  customerId: string;
}

export interface DirectoryEntry extends Customer {
  phoneNumberId: string;
  businessAccountId: string;
  /** The Meta user who ran the signup, as Meta's deauthorize callback names them; `null` when unknown. */
  metaUserId: string | null;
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
      meta_user_id TEXT,
      PRIMARY KEY (product, customer_id)
    )`);
    this.#sql.exec(
      "CREATE INDEX IF NOT EXISTS connected_number_meta_user ON connected_number (meta_user_id)",
    );
  }

  /** Whether the customer may claim the number and its account: refused while another customer, of any product, has either. */
  check(
    entry: Omit<DirectoryEntry, "metaUserId" | "phoneNumberId"> & { phoneNumberId: string | null },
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
      `INSERT INTO connected_number (product, customer_id, phone_number_id, business_account_id, meta_user_id)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (product, customer_id) DO UPDATE SET
         phone_number_id = excluded.phone_number_id,
         business_account_id = excluded.business_account_id,
         meta_user_id = excluded.meta_user_id`,
      entry.product,
      entry.customerId,
      entry.phoneNumberId,
      entry.businessAccountId,
      entry.metaUserId,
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
    return this.#customersWhere("phone_number_id", phoneNumberId)[0] ?? null;
  }

  /** The customer whose account this is, or `null`. */
  ownerOfAccount(businessAccountId: string): Customer | null {
    return this.#customersWhere("business_account_id", businessAccountId)[0] ?? null;
  }

  /** The customers whose signup the Meta user ran. */
  customersOfMetaUser(metaUserId: string): Customer[] {
    return this.#customersWhere("meta_user_id", metaUserId);
  }

  #takenByAnother(
    column: "phone_number_id" | "business_account_id",
    value: string,
    customer: Customer,
  ) {
    return this.#customersWhere(column, value).some(
      (owner) => owner.product !== customer.product || owner.customerId !== customer.customerId,
    );
  }

  #customersWhere(
    column: "phone_number_id" | "business_account_id" | "meta_user_id",
    value: string,
  ) {
    return this.#sql
      .exec<{ product: string; customer_id: string }>(
        `SELECT product, customer_id FROM connected_number WHERE ${column} = ?`,
        value,
      )
      .toArray()
      .map((row) => ({ product: row.product, customerId: row.customer_id }));
  }
}

export function directoryOf(env: Cloudflare.Env) {
  return env.DIRECTORY.get(env.DIRECTORY.idFromName(directoryName));
}

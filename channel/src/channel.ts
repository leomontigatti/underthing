import { WorkerEntrypoint } from "cloudflare:workers";
import { contractVersion } from "@underthing/contract";
import type {
  Connection,
  MediaResult,
  MetaRefusal,
  NotConnected,
  Recipient,
  SendResult,
  SignupFinish,
  SignupLaunch,
  SignupResult,
  TemplateDraft,
  TemplateMessage,
  WhatsappChannel as WhatsappChannelContract,
} from "@underthing/contract";

import { connectionOf } from "./connection.ts";
import type { Customer } from "./directory.ts";
import { errorClass, log } from "./log.ts";
import { productBinding } from "./products.ts";
import { secretOf } from "./secrets.ts";

// The channel's entrypoint (mirana's ADR-0019 § The two directions): what a
// product calls through its service binding to this Worker. The product is
// named by the binding's `props`, never by an argument, so a product's code
// cannot reach another's customers; each customer's calls run in its
// connection's object (`connection.ts`), where its token stays.

/** What a product's binding to the channel sets: its name, and the contract version it speaks. */
export interface ChannelProps {
  product: string;
  contractVersion: number;
}

export class WhatsappChannel
  extends WorkerEntrypoint<Cloudflare.Env, ChannelProps>
  implements WhatsappChannelContract
{
  /** The product's customer, refused unless the binding names a product the channel serves, in this contract's version. */
  #customer(customerId: string): Customer {
    // What the binding's props say, unchecked: a binding is configuration, not code.
    const props: Partial<ChannelProps> | undefined = this.ctx.props;
    const product = props?.product;
    if (typeof product !== "string" || !productBinding(this.env, product)) {
      throw new Error("The binding's props name no product the channel serves");
    }
    if (props?.contractVersion !== contractVersion) {
      throw new Error(`The channel speaks contract version ${contractVersion} only`);
    }
    if (typeof customerId !== "string" || customerId.length === 0) {
      throw new TypeError("A customer's id is a non-empty string");
    }
    return { product, customerId };
  }

  #connection(customerId: string) {
    const customer = this.#customer(customerId);
    return { customer, stub: connectionOf(this.env, customer) };
  }

  async signupLaunch(): Promise<SignupLaunch | null> {
    this.#customer("signup");
    const { META_APP_ID, WHATSAPP_SIGNUP_CONFIG_ID } = this.env;
    if (!META_APP_ID || !WHATSAPP_SIGNUP_CONFIG_ID) {
      return null;
    }
    // The secrets the signup's finish needs: one the store lacks is a setting underthing misses.
    try {
      await Promise.all([
        secretOf(this.env.META_APP_SECRET, "META_APP_SECRET"),
        secretOf(this.env.CHANNEL_ENCRYPTION_KEY, "CHANNEL_ENCRYPTION_KEY"),
      ]);
    } catch (error) {
      log.warn("signup", "a secret the signup needs could not be read", {
        error: errorClass(error),
      });
      return null;
    }
    return { appId: META_APP_ID, configurationId: WHATSAPP_SIGNUP_CONFIG_ID };
  }

  async finishSignup(customerId: string, finish: SignupFinish): Promise<SignupResult> {
    const { customer, stub } = this.#connection(customerId);
    return stub.finishSignup(customer, finish);
  }

  async connection(customerId: string): Promise<Connection | null> {
    const { customer, stub } = this.#connection(customerId);
    return stub.connection(customer);
  }

  async disconnect(customerId: string): Promise<{ ok: true }> {
    const { customer, stub } = this.#connection(customerId);
    return stub.disconnect(customer);
  }

  async sendTemplate(customerId: string, message: TemplateMessage): Promise<SendResult> {
    const { customer, stub } = this.#connection(customerId);
    return stub.sendTemplate(customer, message);
  }

  async sendText(
    customerId: string,
    message: { to: Recipient; text: string },
  ): Promise<SendResult> {
    const { customer, stub } = this.#connection(customerId);
    return stub.sendText(customer, message);
  }

  async showTyping(
    customerId: string,
    messageId: string,
  ): Promise<{ ok: true } | MetaRefusal | NotConnected> {
    const { customer, stub } = this.#connection(customerId);
    return stub.showTyping(customer, messageId);
  }

  async openMedia(customerId: string, mediaId: string, range: string | null): Promise<MediaResult> {
    const { customer, stub } = this.#connection(customerId);
    return stub.openMedia(customer, mediaId, range);
  }

  async createTemplate(
    customerId: string,
    draft: TemplateDraft,
  ): Promise<{ ok: true; templateId: string; status: string } | MetaRefusal | NotConnected> {
    const { customer, stub } = this.#connection(customerId);
    return stub.createTemplate(customer, draft);
  }

  async readTemplate(
    customerId: string,
    templateId: string,
  ): Promise<
    { ok: true; status: string; rejectedReason: string | null } | MetaRefusal | NotConnected
  > {
    const { customer, stub } = this.#connection(customerId);
    return stub.readTemplate(customer, templateId);
  }

  async templateNames(
    customerId: string,
  ): Promise<{ ok: true; names: string[] } | MetaRefusal | NotConnected> {
    const { customer, stub } = this.#connection(customerId);
    return stub.templateNames(customer);
  }
}

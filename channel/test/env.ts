import type { WhatsappChannel as WhatsappChannelEntrypoint } from "../src/channel.ts";

// The bindings only the tests have (`vitest.config.ts`): the channel as each
// product reaches it, through a binding whose props name the product.
declare global {
  namespace Cloudflare {
    interface Env {
      CHANNEL_AS_FAKE: Service<WhatsappChannelEntrypoint>;
      CHANNEL_AS_STRANGER: Service<WhatsappChannelEntrypoint>;
      CHANNEL_AS_FAKE_V2: Service<WhatsappChannelEntrypoint>;
    }
  }
}

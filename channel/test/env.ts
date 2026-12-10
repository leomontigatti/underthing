import type { WhatsappChannel as WhatsappChannelEntrypoint } from "../src/channel.ts";

// The bindings only the tests have (`vitest.config.ts`): the channel as each
// product reaches it, through a binding whose props name the product. The
// channel's tsconfig is one program for `src` and `test`, so `src` sees them
// too: nothing in `src` may read a `CHANNEL_AS_*` binding.
declare global {
  namespace Cloudflare {
    interface Env {
      CHANNEL_AS_FAKE: Service<WhatsappChannelEntrypoint>;
      CHANNEL_AS_STRANGER: Service<WhatsappChannelEntrypoint>;
      CHANNEL_AS_FAKE_V2: Service<WhatsappChannelEntrypoint>;
    }
  }
}

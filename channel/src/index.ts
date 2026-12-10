import { handleDeauthorize } from "./deauthorize.ts";
import { handleWebhook } from "./webhook.ts";

// underthing's WhatsApp channel (mirana's ADR-0018 and ADR-0019): Meta's
// webhook, read into the contract's events and handed to each product.

export { WhatsappChannel } from "./channel.ts";
export { WhatsappConnection } from "./connection.ts";
export { WhatsappDirectory } from "./directory.ts";

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === "/whatsapp/webhook") {
      return handleWebhook(request, env);
    }
    if (pathname === "/meta/deauthorize") {
      return handleDeauthorize(request, env);
    }
    return new Response(null, { status: 404 });
  },
} satisfies ExportedHandler<Cloudflare.Env>;

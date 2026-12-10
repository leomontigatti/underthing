# underthing-channel

underthing's WhatsApp channel: the Worker that holds the Meta app's side of
WhatsApp for every product that uses it, such as mirana (mirana's
[ADR-0018](https://github.com/leomontigatti/mirana/blob/main/docs/adr/0018-product-named-mirana-underthing-the-channel.md)
[ADR-0019](https://github.com/leomontigatti/mirana/blob/main/docs/adr/0019-the-channel-contract-between-mirana-and-underthing.md)
and [ADR-0020](https://github.com/leomontigatti/mirana/blob/main/docs/adr/0020-coexistence-the-practice-keeps-the-whatsapp-business-app.md)).
The contract it keeps with each product is in [`../contract`](../contract).

| File                   | What                                                                                       |
| ---------------------- | ------------------------------------------------------------------------------------------ |
| `src/webhook.ts`       | Meta's webhook (`/whatsapp/webhook`): signature, routing, synchronous delivery             |
| `src/webhook-read.ts`  | Meta's payload read into the contract's events, element by element                         |
| `src/directory.ts`     | The directory Durable Object: number and account to product and customer (ADR-0012)        |
| `src/products.ts`      | Each product's binding (`PRODUCT_<NAME>`) and the delivery to it                           |
| `src/channel.ts`       | `WhatsappChannel`, the entrypoint products call, the product named by the binding's props  |
| `src/connection.ts`    | One Durable Object per customer's connection: sealed token and PIN, signup, sends, retries |
| `src/graph-api.ts`     | Meta's Graph API: sends, typing, media, templates, signup's calls                          |
| `src/cipher.ts`        | Each connection's key (HKDF from `CHANNEL_ENCRYPTION_KEY`) sealing its token and PIN       |
| `src/deauthorize.ts`   | Meta's deauthorize callback (`/meta/deauthorize`)                                          |
| `test/fake-product.ts` | The product the tests deliver to                                                           |

```sh
pnpm test    # Vitest in workerd (Cloudflare's Vitest integration)
pnpm check   # tsc
```

## Decisions

- **One Durable Object per connection**, named by product and customer, beside
  the one directory object. A signup awaits Meta between its check and its
  write, so its changes are serialized in one place; the token is opened once
  and kept in memory; each object's alarm retries its own deliveries; and no
  customer's failure or load reaches another's.
- **The product's entrypoint is `ChannelProduct`**: each product's Worker
  exports a `WorkerEntrypoint` of that name, which `wrangler.jsonc` binds as
  `PRODUCT_<NAME>`.
- **A rejected element's key** is the SHA-256, in hex, of
  `JSON.stringify([field, element])`.
- **Deauthorize** names a Meta user; each connection keeps the user
  `debug_token` gave for its signup's token, and the callback fails those
  connections made before Meta signed the request. Meta's documentation does
  not say whether removing a Facebook Login for Business integration calls it,
  nor whether its `user_id` is `debug_token`'s: check both with a test business
  before relying on it. A removal also comes as the webhook's `PARTNER_REMOVED`.
- **Delivery size**: a history chunk's delivery is about twice Meta's JSON
  (each message keeps its `payload`). 40,000 messages (16.5 MB from Meta) fit
  RPC's 32 MiB; 80,000 do not, and the call would answer 500 until Meta gives
  up.

Nothing here is deployed yet: see the root README.

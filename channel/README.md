# underthing-channel

underthing's WhatsApp channel: the Worker that holds the Meta app's side of
WhatsApp for every product that uses it, such as mirana (mirana's
[ADR-0018](https://github.com/leomontigatti/mirana/blob/main/docs/adr/0018-product-named-mirana-underthing-the-channel.md)
and [ADR-0019](https://github.com/leomontigatti/mirana/blob/main/docs/adr/0019-the-channel-contract-between-mirana-and-underthing.md)).
The contract it keeps with each product is in [`../contract`](../contract).

| File                  | What                                                                                     |
| --------------------- | ---------------------------------------------------------------------------------------- |
| `src/webhook.ts`      | Meta's webhook (`/whatsapp/webhook`): signature, routing, synchronous delivery           |
| `src/webhook-read.ts` | Meta's payload read into the contract's events, element by element                       |
| `src/directory.ts`    | The directory Durable Object: number and account to product and customer (ADR-0012)      |
| `src/products.ts`     | Each product's binding (`PRODUCT_<NAME>`) and the delivery to it                         |
| `test/fake-product.ts`| The product the tests deliver to                                                         |

```sh
pnpm test    # Vitest in workerd (Cloudflare's Vitest integration)
pnpm check   # tsc
```

Nothing here is deployed yet: see the root README.

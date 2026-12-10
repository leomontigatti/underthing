// The Worker the tests run against: the channel's, plus the fake product.
// Each export is named: Cloudflare's pool finds entrypoints by name, not through `export *`.
export { default, WhatsappChannel, WhatsappConnection, WhatsappDirectory } from "../src/index.ts";
export { FakeProduct } from "./fake-product.ts";

// The contract between underthing's WhatsApp channel and each product that
// uses it (mirana's ADR-0019). Within a version a change only adds: a new
// event kind, a new optional field, or a new member of a `reason`, `state`,
// `mode` or `action` union, which a product treats as an unknown failure or
// state; a product ignores an event kind it does not know. A removal or a
// changed meaning is a new version, and the channel serves both until every
// product moved.

/**
 * The version a product states in its binding's `props`, and the channel in
 * each delivery. The authority: the package's version and the git tags
 * (`contract-v<version>.<n>`) follow it.
 */
export const contractVersion = 1;

export type * from "./channel.ts";
export type * from "./events.ts";

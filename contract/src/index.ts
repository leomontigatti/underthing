// The contract between underthing's WhatsApp channel and each product that
// uses it (mirana's ADR-0019). Within a version a change only adds: a new
// event kind, a new optional field. A removal or a changed meaning is a new
// version, and the channel serves both until every product moved.

/** The version a product states in its binding's `props`, and the channel in each delivery. */
export const contractVersion = 1;

export type * from "./channel.ts";
export type * from "./events.ts";

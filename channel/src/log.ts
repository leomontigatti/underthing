// The channel's one way to log, as fields Workers Logs can filter by. A field
// holds an id, a count or a code, never a message's, contact's or history's
// content, and never Meta's error text, which can quote what was sent.

type LogFields = Record<string, string | number | boolean | null>;

/** What a caught value was, by its class alone: its message can quote content. */
export function errorClass(error: unknown): string {
  return error instanceof Error ? error.name : typeof error;
}

export const log = {
  info: (tag: string, message: string, fields: LogFields = {}) =>
    console.log({ ...fields, tag, message }),
  warn: (tag: string, message: string, fields: LogFields = {}) =>
    console.warn({ ...fields, tag, message }),
  error: (tag: string, message: string, fields: LogFields = {}) =>
    console.error({ ...fields, tag, message }),
};

import type { Lang, RouteKey } from "./site.ts";

export class RawHtml {
  readonly markup: string;
  constructor(markup: string) {
    this.markup = markup;
  }
  toString() {
    return this.markup;
  }
}

type Value = RawHtml | string | number | false | null | undefined;

const entities = new Map([
  ["&", "&amp;"],
  ["<", "&lt;"],
  [">", "&gt;"],
  ['"', "&quot;"],
]);

/** `text` escaped for HTML text and for a double-quoted attribute value. */
export function escape(text: string) {
  return text.replace(/[&<>"]/g, (char) => entities.get(char) ?? char);
}

/** Escapes each value except a `RawHtml`; `false`, `null` and `undefined` write nothing. */
export function html(strings: TemplateStringsArray, ...values: Value[]): RawHtml {
  let markup = strings[0] ?? "";
  values.forEach((value, index) => {
    if (value instanceof RawHtml) {
      markup += value.markup;
    } else if (value !== false && value !== null && value !== undefined) {
      markup += escape(String(value));
    }
    markup += strings[index + 1] ?? "";
  });
  return new RawHtml(markup);
}

export interface Page {
  lang: Lang;
  route: RouteKey;
  title: string;
  description: string;
  body: RawHtml;
}

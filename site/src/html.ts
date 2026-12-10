import type { Lang, RouteKey } from "./site.ts";

/** Markup that is already HTML: `html` puts it in as is. */
export class Html {
  readonly markup: string;
  constructor(markup: string) {
    this.markup = markup;
  }
  toString() {
    return this.markup;
  }
}

type Value = Html | string | number | false | null | undefined;

const entities: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
};

/** `text` escaped for HTML text and for a double-quoted attribute value. */
export function escape(text: string) {
  return text.replace(/[&<>"]/g, (char) => entities[char] ?? char);
}

/**
 * A template of markup. Each value is escaped, except markup another `html`
 * made; `false`, `null` and `undefined` write nothing.
 */
export function html(strings: TemplateStringsArray, ...values: Value[]): Html {
  let markup = strings[0] ?? "";
  values.forEach((value, index) => {
    if (value instanceof Html) {
      markup += value.markup;
    } else if (value !== false && value !== null && value !== undefined) {
      markup += escape(String(value));
    }
    markup += strings[index + 1] ?? "";
  });
  return new Html(markup);
}

/** A page of the site, in one language; `build.ts` wraps its body in the layout. */
export interface Page {
  lang: Lang;
  route: RouteKey;
  title: string;
  description: string;
  body: Html;
}

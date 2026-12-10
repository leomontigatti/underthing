import { html } from "./html.ts";
import { CONTACT, type Lang } from "./site.ts";

export function contact(lang: Lang) {
  const todo = lang === "es" ? "TODO: email de contacto" : "TODO: contact email";
  const email = CONTACT.email
    ? html`<a href="mailto:${CONTACT.email}">${CONTACT.email}</a>`
    : html`<mark class="todo">${todo}</mark>`;
  const phone =
    CONTACT.phone &&
    html` · <a href="tel:${CONTACT.phone.replace(/[^+\d]/g, "")}">${CONTACT.phone}</a>`;
  return html`${email}${phone}`;
}

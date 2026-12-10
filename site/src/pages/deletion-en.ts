// English version of /eliminacion-de-datos. Keep both in step.
import { contact } from "../contact.ts";
import { html, type Page } from "../html.ts";
import { LAST_UPDATED, ROUTES } from "../site.ts";

export const page: Page = {
  lang: "en",
  route: "deletion",
  title: "Data deletion",
  description:
    "How to ask for your data to be deleted from underthing's app.",
  body: html`
  <h1>How to ask for your data to be deleted</h1>
  <p class="muted">Last updated: <time datetime="${LAST_UPDATED.iso}">${LAST_UPDATED.en}</time></p>

  <h2>If you are a patient of a practice</h2>
  <p>
    Your practice decides about your data (see the
    <a href="${ROUTES.privacy.en}">privacy policy</a>). You have two ways to ask:
  </p>
  <ol>
    <li>
      <strong>Ask your practice</strong>, over the same WhatsApp chat or however
      you usually reach them.
    </li>
    <li>
      <strong>Or write to us</strong> at ${contact("en")} with the subject
      "Data deletion", including:
      <ul>
        <li>your name;</li>
        <li>the phone number you use to message the practice on WhatsApp;</li>
        <li>the practice's name.</li>
      </ul>
    </li>
  </ol>
  <p>
    If you write to us, we confirm the request is yours (for example, with a
    message to the number you gave us), pass it to the practice and help it
    comply.
  </p>

  <h2>If you are a member of a practice's staff</h2>
  <p>
    Ask your practice's administrator to close your account, or write to us at
    ${contact("en")} from your account's email address, with the subject
    "Data deletion". We delete your account, your sign-in data and your Telegram
    link.
  </p>

  <h2>What happens next</h2>
  <ul>
    <li>
      We answer within 5 business days (article 16 of Argentina's Law 25.326),
      saying what was deleted and, if anything could not be, why.
    </li>
    <li>
      Your contact details, appointments and the WhatsApp conversations stored in
      the app are deleted.
    </li>
    <li>
      Clinical records may be excluded: the law requires the practice to keep
      them for a minimum period (Law 26.529). They then stay stored, encrypted,
      for that purpose only.
    </li>
    <li>Backups that still contain your data are deleted automatically when their rotation periods expire.</li>
    <li>
      Messages left on your phone, the practice's phone or WhatsApp are outside
      our control: you can delete them from WhatsApp.
    </li>
  </ul>

  <h2>If you only want to stop receiving messages</h2>
  <p>
    Say so in the same WhatsApp chat or tell the practice: you will get no more
    messages started by the practice.
  </p>
  `,
};

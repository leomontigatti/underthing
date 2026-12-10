import { contact } from "../contact.ts";
import { html, type Page } from "../html.ts";
import { LEGAL, ROUTES } from "../site.ts";

export const page: Page = {
  lang: "en",
  route: "home",
  title: "underthing — software for health practices",
  description:
    "underthing builds software for health practices: scheduling, appointments, WhatsApp reminders and an assistant for patients.",
  body: html`
  <h1>Software for health practices</h1>
  <p class="lead">
    underthing builds an app that lets health practices and practitioners run
    their schedule and talk to their patients over WhatsApp.
  </p>
  <p>It is in development. What it does:</p>
  <ul>
    <li>A schedule for the practice and for each practitioner.</li>
    <li>Appointments: booking, confirming, rescheduling and cancelling them.</li>
    <li>Appointment reminders over WhatsApp, from the practice's own number.</li>
    <li>
      An assistant that answers patients over WhatsApp on the practice's
      behalf: it offers appointments and answers questions about the schedule.
    </li>
  </ul>
  <p>
    Patients' data belongs to the practice. underthing processes it on the
    practice's behalf and for nothing else, as the
    <a href="${ROUTES.privacy.en}">privacy policy</a> explains.
  </p>

  <h2>Who is behind it</h2>
  <p>
    underthing is the trade name of ${LEGAL.name}, a sole trader registered with
    ARCA (Argentina's tax agency) under CUIT ${LEGAL.cuit}, in ${LEGAL.country}.
    Registered activity: ${LEGAL.activity.en}.
  </p>

  <h2>Contact</h2>
  <p>
    If you run a practice and are interested, or have a question about your
    data, write to ${contact("en")}.
  </p>
  `,
};

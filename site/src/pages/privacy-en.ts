// DRAFT — NEEDS REVIEW BY COUNSEL before it is relied on. English version of
// /privacidad; the Spanish page prevails. Keep both in step.
import { contact } from "../contact.ts";
import { html, type Page } from "../html.ts";
import { LAST_UPDATED, LEGAL, ROUTES } from "../site.ts";

export const page: Page = {
  lang: "en",
  route: "privacy",
  title: "Privacy policy",
  description: "How underthing processes personal data in its app for health practices.",
  body: html`
  <h1>Privacy policy</h1>
  <p class="muted">Last updated: <time datetime="${LAST_UPDATED.iso}">${LAST_UPDATED.en}</time></p>

  <p>
    This policy explains what personal data underthing's app for health practices
    and practitioners (the "app") processes, why, who we share it with and how you
    can exercise your rights. It also covers this website. It is a translation of
    the <a href="${ROUTES.privacy.es}" hreflang="es-AR" lang="es">Spanish version</a>,
    which prevails.
  </p>

  <h2>1. Who we are</h2>
  <p>
    underthing is the trade name of <strong>${LEGAL.name}</strong>, CUIT
    ${LEGAL.cuit}, ${LEGAL.country} ("underthing", "we"). Contact:
    ${contact("en")}.
  </p>

  <h2>2. The practice decides; underthing processes data on its behalf</h2>
  <p>
    Each practice or practitioner using the app (the "practice") is the
    <strong>data controller</strong> of its patients' data: it decides what data
    it records, what it uses it for and how long it keeps it.
  </p>
  <p>
    underthing is a <strong>data processor</strong> ("encargado del
    tratamiento"): it processes data on the practice's behalf, under article 25 of
    Argentina's Personal Data Protection Law 25.326. We process that data only to
    provide the service and on the practice's instructions; we do not use it for
    our own purposes and do not disclose it to third parties, except to the
    sub-processors in section 5 and when a law or a competent authority requires
    it.
  </p>
  <p>
    For the accounts of practices' staff and for messages you send us directly,
    underthing is the controller.
  </p>

  <h2>3. What data we process</h2>
  <h3>Practice staff</h3>
  <ul>
    <li>Name, email, role and permissions within the practice.</li>
    <li>Sign-in data: the password, stored irreversibly transformed (hashed), and open sessions.</li>
  </ul>
  <h3>The practice's patients</h3>
  <ul>
    <li>Identification and contact details: name, phone, email and whatever else the practice records.</li>
    <li>Appointments: dates, times, practitioner, status, cancellations and changes.</li>
    <li>
      Clinical records and notes the practice keeps. These are health data,
      sensitive data under Law 25.326.
    </li>
    <li>
      WhatsApp messages exchanged with the practice's number: the text, voice
      notes and files sent, the phone number, the profile name and the date and
      time of each message.
    </li>
  </ul>
  <h3>Technical data</h3>
  <p>
    Service logs (for example IP address, request times and errors), to run and
    protect it. This website uses no cookies and no analytics.
  </p>

  <h2>4. What we use it for</h2>
  <ul>
    <li>Keeping the practice's schedule and managing appointments.</li>
    <li>Sending patients appointment reminders and confirmations over WhatsApp, from the practice's number.</li>
    <li>
      Running the practice's assistant: an AI model reads patients' messages and
      drafts replies to offer, book, reschedule or cancel appointments and answer
      questions about the schedule. Before each reply it drafts is sent, the model
      checks it contains no clinical information and no data about patients that
      number may not ask about. Voice
      notes patients send are transcribed to text so the assistant can read
      them. Appointment changes are carried out by the app under the practice's
      rules, only once the patient accepts them. When the assistant cannot
      resolve something, it hands the conversation to a person at the practice.
    </li>
    <li>
      Notifying the practice's staff, within the app, of new and cancelled
      appointments and of conversations that need a person. Those
      conversations stay in the app's inbox, where staff read and answer
      patients.
    </li>
    <li>Storing the clinical records the practice keeps.</li>
    <li>Providing support, keeping the service secure and meeting legal obligations.</li>
  </ul>
  <p>
    We do not sell personal data, do not use it for advertising and do not use
    it to train AI models.
  </p>

  <h2>5. Sub-processors and countries</h2>
  <p>
    We use these providers to run the service. They process data on our behalf
    and only for the stated purpose. They are outside Argentina, so data is
    transferred to other countries:
  </p>
  <ul>
    <li>
      The app's data (patients' and staff's) is stored in the United States, at
      Cloudflare, which hosts the app.
    </li>
    <li>
      WhatsApp conversations with the practice's number (patients' and those of
      numbers that match no patient yet, staff's replies included) and the
      schedule data the assistant needs to answer (for example the patient's
      first name, their upcoming appointments, the practitioner and the
      service) are sent to
      Anthropic, in the United States, because its model is the one that reads
      them and drafts the assistant's replies.
    </li>
  </ul>
  <div class="table-wrap">
    <table>
      <thead>
        <tr><th scope="col">Provider</th><th scope="col">Purpose</th><th scope="col">Where</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Cloudflare, Inc.</td>
          <td>
            Hosting the app and this website; database and staff sign-in. With Workers AI, transcribing patients' voice notes to text;
            Cloudflare does not use that data to train models.
          </td>
          <td>
            United States, where data is stored. Each connection goes through a
            Cloudflare data centre, which may be in Argentina. Voice notes are transcribed in whichever Cloudflare data
            centres run the model, in the United States or other countries.
          </td>
        </tr>
        <tr>
          <td>Anthropic, PBC</td>
          <td>
            The assistant's AI model (Claude): it reads conversations with
            patients and the schedule data it needs, drafts the replies and
            checks each one before it is sent. It also reviews the text of the
            message templates staff write.
          </td>
          <td>
            United States. Anthropic may process requests in other countries
            where it operates.
          </td>
        </tr>
        <tr>
          <td>Meta Platforms, Inc. (WhatsApp Business Platform)</td>
          <td>Sending and receiving WhatsApp messages with the practice's number.</td>
          <td>United States and other countries where Meta operates</td>
        </tr>
      </tbody>
    </table>
  </div>

  <h2>6. How long we keep it</h2>
  <ul>
    <li>
      Patients' data is kept while the practice uses the app and as the practice
      decides. Clinical records have minimum retention periods set by law (Law
      26.529), which the practice complies with.
    </li>
    <li>
      When a practice stops using the app, we hand over its data if it asks and
      then delete it within 30 days.
    </li>
    <li>A staff account's data is deleted when the account is closed.</li>
    <li>Backups and service logs are deleted automatically when their rotation periods expire.</li>
  </ul>

  <h2>7. Security</h2>
  <ul>
    <li>All connections are encrypted (HTTPS).</li>
    <li>Data is stored encrypted on Cloudflare's disks.</li>
    <li>Each practice's data is kept separate from every other practice's.</li>
    <li>
      Only staff the practice authorises have access, with their role's
      permissions. underthing accesses a practice's data only when needed to
      provide support or fix a problem.
    </li>
    <li>We keep the data we process confidential, as article 10 of Law 25.326 requires.</li>
  </ul>

  <h2>8. Your rights</h2>
  <p>You can ask to access your data, and to have it corrected, updated or deleted.</p>
  <ul>
    <li>
      <strong>If you are a patient</strong>, ask your practice, which decides
      about your data. You can also write to us: we pass your request to the
      practice and help it comply.
    </li>
    <li>
      <strong>If you are a member of a practice's staff</strong>, ask your
      practice's administrator or write to us directly.
    </li>
  </ul>
  <p>
    To write to us: ${contact("en")}. We will ask for what we need to
    confirm you are the person the data is about. Access requests are answered
    within 10 calendar days, and correction or deletion within 5 business days
    (articles 14 and 16 of Law 25.326). Deletion may not cover data the practice
    must keep by law, such as clinical records. See also the
    <a href="${ROUTES.deletion.en}">data deletion instructions</a>.
  </p>
  <p>
    If you are a patient and do not want any more WhatsApp messages started by
    the practice, say so in the same chat or tell the practice.
  </p>

  <h2>9. Supervisory authority</h2>
  <p>
    You may exercise your right of access free of charge at intervals of no less
    than six months, unless a legitimate interest is shown (article 14(3) of Law
    25.326). Argentina's Agency for Access to Public Information (AAIP), as the
    supervisory authority under Law 25.326, handles complaints from anyone whose
    rights under the data protection rules have been infringed.
    (<a href="https://www.argentina.gob.ar/aaip">argentina.gob.ar/aaip</a>)
  </p>

  <h2>10. Minors</h2>
  <p>
    Practices may treat minors. Their data is recorded by the practice and
    managed by their parents or legal guardians, who can exercise the rights in
    section 8.
  </p>

  <h2>11. Changes</h2>
  <p>
    If we change this policy, we publish the new version here with its date.
    Practices are told in advance of significant changes.
  </p>

  <h2>12. Contact</h2>
  <p>
    ${LEGAL.name} (underthing), CUIT ${LEGAL.cuit}. ${contact("en")}.
  </p>
  `,
};

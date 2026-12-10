import { contact } from "../contact.ts";
import { html, type Page } from "../html.ts";
import { LEGAL, ROUTES } from "../site.ts";

export const page: Page = {
  lang: "es",
  route: "home",
  title: "underthing — software para consultorios de salud",
  description:
    "underthing hace software para consultorios y profesionales de la salud: agenda, turnos, recordatorios por WhatsApp y un asistente para pacientes.",
  body: html`
  <h1>Software para consultorios de salud</h1>
  <p class="lead">
    underthing hace una aplicación para que consultorios y profesionales de la
    salud manejen su agenda y hablen con sus pacientes por WhatsApp.
  </p>
  <p>Está en desarrollo. Lo que hace:</p>
  <ul>
    <li>Agenda del consultorio y de cada profesional.</li>
    <li>Turnos: pedirlos, confirmarlos, moverlos y cancelarlos.</li>
    <li>Recordatorios de turnos por WhatsApp, desde el número del consultorio.</li>
    <li>
      Un asistente que responde a los pacientes por WhatsApp en nombre del
      consultorio: les ofrece turnos y contesta consultas sobre su agenda.
    </li>
  </ul>
  <p>
    Los datos de los pacientes son del consultorio. underthing los trata por
    cuenta del consultorio y para nada más: lo explicamos en la
    <a href="${ROUTES.privacy.es}">política de privacidad</a>.
  </p>

  <h2>Quién está detrás</h2>
  <p>
    underthing es el nombre comercial de ${LEGAL.name}, monotributista inscripto
    en ARCA con CUIT ${LEGAL.cuit}, en ${LEGAL.country}. Actividad:
    ${LEGAL.activity.es}.
  </p>

  <h2>Contacto</h2>
  <p>
    Si tenés un consultorio y te interesa, o tenés una consulta sobre tus datos,
    escribinos a ${contact("es")}.
  </p>
  `,
};

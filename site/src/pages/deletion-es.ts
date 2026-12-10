// Data deletion instructions. Meta's app settings may point here
// ("Data deletion instructions URL"). Keep /en/data-deletion in step.
import { contact } from "../contact.ts";
import { html, type Page } from "../html.ts";
import { LAST_UPDATED, ROUTES } from "../site.ts";

export const page: Page = {
  lang: "es",
  route: "deletion",
  title: "Eliminación de datos",
  description:
    "Cómo pedir que se eliminen tus datos de la aplicación de underthing.",
  body: html`
  <h1>Cómo pedir que se eliminen tus datos</h1>
  <p class="muted">Última actualización: <time datetime="${LAST_UPDATED.iso}">${LAST_UPDATED.es}</time></p>

  <h2>Si sos paciente de un consultorio</h2>
  <p>
    Tus datos los decide tu consultorio (lo explicamos en la
    <a href="${ROUTES.privacy.es}">política de privacidad</a>). Tenés dos caminos:
  </p>
  <ol>
    <li>
      <strong>Pedíselo a tu consultorio</strong>, por el mismo WhatsApp o como
      hables con ellos habitualmente.
    </li>
    <li>
      <strong>O escribinos</strong> a ${contact("es")} con el asunto
      "Eliminación de datos" e incluí:
      <ul>
        <li>tu nombre;</li>
        <li>el número de teléfono con el que escribís al consultorio por WhatsApp;</li>
        <li>el nombre del consultorio.</li>
      </ul>
    </li>
  </ol>
  <p>
    Si nos escribís a nosotros, confirmamos que el pedido es tuyo (por ejemplo,
    con un mensaje al número que nos diste), se lo pasamos al consultorio y lo
    ayudamos a cumplirlo.
  </p>

  <h2>Si sos parte del personal de un consultorio</h2>
  <p>
    Pedile al administrador de tu consultorio que dé de baja tu cuenta, o
    escribinos a ${contact("es")} desde el email de tu cuenta, con el asunto
    "Eliminación de datos". Eliminamos tu cuenta, tus datos de inicio de sesión y
    la vinculación con Telegram.
  </p>

  <h2>Qué pasa después</h2>
  <ul>
    <li>
      Te respondemos dentro de los 5 días hábiles (artículo 16 de la Ley 25.326),
      con lo que se eliminó y, si algo no se pudo eliminar, por qué.
    </li>
    <li>
      Se eliminan tus datos de contacto, tus turnos y tus conversaciones de
      WhatsApp guardadas en la aplicación.
    </li>
    <li>
      La historia clínica puede quedar excluida: la ley obliga al consultorio a
      conservarla por un plazo mínimo (Ley 26.529). En ese caso queda guardada,
      cifrada, solo para eso.
    </li>
    <li>
      Las copias de seguridad que todavía contengan tus datos se borran solas
      cuando vencen sus plazos de rotación.
    </li>
    <li>
      Los mensajes que quedaron en tu teléfono, en el del consultorio o en
      WhatsApp no los controlamos nosotros: podés borrarlos desde WhatsApp.
    </li>
  </ul>

  <h2>Si solo querés dejar de recibir mensajes</h2>
  <p>
    Decilo en el mismo chat de WhatsApp o avisale al consultorio: no te va a
    llegar ningún mensaje más que inicie el consultorio.
  </p>
  `,
};

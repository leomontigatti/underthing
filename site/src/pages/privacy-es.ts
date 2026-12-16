// DRAFT — NEEDS REVIEW BY COUNSEL before it is relied on. Written by the
// developer, not a lawyer. In particular: the international-transfer basis
// (Ley 25.326 art. 12) for patients' messages sent to Anthropic in the United
// States (mirana issue #282, open), retention periods, and where Workers AI
// runs inference. Section 5 states where data goes and why, and claims no
// legal basis for the transfer until #282 settles one. Keep /en/privacy in
// step with this page.
import { contact } from "../contact.ts";
import { html, type Page } from "../html.ts";
import { LAST_UPDATED, LEGAL, ROUTES } from "../site.ts";

export const page: Page = {
  lang: "es",
  route: "privacy",
  title: "Política de privacidad",
  description:
    "Cómo underthing trata los datos personales en su aplicación para consultorios de salud.",
  body: html`
  <h1>Política de privacidad</h1>
  <p class="muted">Última actualización: <time datetime="${LAST_UPDATED.iso}">${LAST_UPDATED.es}</time></p>

  <p>
    Esta política explica qué datos personales trata la aplicación de underthing
    para consultorios y profesionales de la salud (la "aplicación"), para qué, con
    quién los compartimos y cómo podés ejercer tus derechos. También cubre este
    sitio web.
  </p>

  <h2>1. Quiénes somos</h2>
  <p>
    underthing es el nombre comercial de <strong>${LEGAL.name}</strong>, CUIT
    ${LEGAL.cuit}, ${LEGAL.country} ("underthing", "nosotros"). Contacto:
    ${contact("es")}.
  </p>

  <h2>2. El consultorio decide; underthing trata los datos por su cuenta</h2>
  <p>
    Cada consultorio o profesional que usa la aplicación (el "consultorio") es el
    <strong>responsable</strong> de los datos de sus pacientes: decide qué datos
    carga, para qué los usa y cuánto tiempo los guarda.
  </p>
  <p>
    underthing es <strong>encargado del tratamiento</strong>: presta un servicio de
    tratamiento de datos por cuenta del consultorio, en los términos del artículo
    25 de la Ley 25.326 de Protección de los Datos Personales. Tratamos esos datos
    solo para prestar el servicio y según las instrucciones del consultorio, no
    los usamos para fines propios y no los cedemos a terceros, salvo a los
    subencargados de la sección 5 y cuando una ley o una autoridad competente lo
    exija.
  </p>
  <p>
    Para los datos de las cuentas del personal de los consultorios y para los
    mensajes que nos mandás directamente, underthing es responsable.
  </p>

  <h2>3. Qué datos tratamos</h2>
  <h3>Personal del consultorio</h3>
  <ul>
    <li>Nombre, email, rol y permisos dentro del consultorio.</li>
    <li>
      Datos de inicio de sesión: la contraseña, que se guarda transformada de forma
      irreversible (hash), y las sesiones abiertas.
    </li>
  </ul>
  <h3>Pacientes del consultorio</h3>
  <ul>
    <li>Datos de identificación y contacto: nombre, teléfono, email y los que cargue el consultorio.</li>
    <li>Turnos: fechas, horarios, profesional, estado, cancelaciones y cambios.</li>
    <li>
      Historia clínica y notas que lleve el consultorio. Son datos de salud, datos
      sensibles según la Ley 25.326.
    </li>
    <li>
      Mensajes de WhatsApp intercambiados con el número del consultorio: el texto,
      los audios y archivos que se envíen, el número de teléfono, el nombre de
      perfil y la fecha y hora de cada mensaje.
    </li>
  </ul>
  <h3>Datos técnicos</h3>
  <p>
    Registros técnicos del servicio (por ejemplo, dirección IP, fecha y hora de
    las solicitudes y errores), para operarlo y protegerlo. Este sitio web no usa
    cookies ni herramientas de analítica.
  </p>

  <h2>4. Para qué los usamos</h2>
  <ul>
    <li>Llevar la agenda del consultorio y gestionar los turnos.</li>
    <li>Enviar a los pacientes recordatorios y confirmaciones de turnos por WhatsApp, desde el número del consultorio.</li>
    <li>
      Operar el asistente del consultorio: un modelo de inteligencia artificial
      lee los mensajes de los pacientes y redacta respuestas para ofrecer, pedir,
      cambiar o cancelar turnos y contestar consultas sobre la agenda. Antes de
      enviar cada respuesta que redacta, el modelo la revisa para que no incluya
      información clínica ni datos de pacientes por los que ese número no puede
      preguntar. Los audios que mandan los pacientes se
      transcriben a texto para que el asistente pueda leerlos. Los cambios de
      turno los ejecuta la aplicación con las reglas del consultorio, solo cuando
      el paciente los acepta. Cuando el asistente no puede resolver algo, pasa la
      conversación a una persona del consultorio.
    </li>
    <li>
      Avisar al personal del consultorio, dentro de la aplicación, de turnos
      nuevos, cancelaciones y conversaciones que necesitan a una persona. Esas
      conversaciones quedan en la bandeja de entrada de la aplicación, desde
      donde el personal lee y responde a los pacientes.
    </li>
    <li>Guardar la historia clínica que registra el consultorio.</li>
    <li>Dar soporte, mantener la seguridad del servicio y cumplir obligaciones legales.</li>
  </ul>
  <p>
    No vendemos datos personales, no los usamos para publicidad y no los usamos
    para entrenar modelos de inteligencia artificial.
  </p>

  <h2>5. Subencargados y países</h2>
  <p>
    Para prestar el servicio usamos estos proveedores, que tratan datos por
    nuestra cuenta y solo para lo indicado. Están fuera de Argentina, así que los
    datos se transfieren a otros países:
  </p>
  <ul>
    <li>
      Los datos de la aplicación (los de los pacientes y los del personal) se
      guardan en Estados Unidos, en Cloudflare, que aloja la aplicación.
    </li>
    <li>
      Las conversaciones de WhatsApp con el número del consultorio (las de
      pacientes y las de números que todavía no corresponden a ningún paciente,
      incluidas las respuestas del personal) y los datos de agenda que el
      asistente necesita para contestar (por ejemplo, el nombre de pila del
      paciente, sus próximos turnos, el profesional y el servicio) se envían a Anthropic, en Estados Unidos,
      porque su modelo es el que los lee y redacta las respuestas del asistente.
    </li>
  </ul>
  <div class="table-wrap">
    <table>
      <thead>
        <tr><th scope="col">Proveedor</th><th scope="col">Para qué</th><th scope="col">Dónde</th></tr>
      </thead>
      <tbody>
        <tr>
          <td>Cloudflare, Inc.</td>
          <td>
            Alojamiento de la aplicación y de este sitio; base de datos e inicio
            de sesión del personal. Con Workers AI, transcripción a texto
            de los audios de los pacientes; Cloudflare no usa esos datos para
            entrenar modelos.
          </td>
          <td>
            Estados Unidos, donde se guardan los datos. Cada conexión pasa por un centro
            de datos de Cloudflare, que puede estar en Argentina. Los audios se transcriben en los centros de datos
            de Cloudflare que tienen el modelo, en Estados Unidos o en otros países.
          </td>
        </tr>
        <tr>
          <td>Anthropic, PBC</td>
          <td>
            Modelo de inteligencia artificial (Claude) del asistente: lee las
            conversaciones con los pacientes y los datos de agenda que necesita,
            redacta las respuestas y revisa cada una antes de enviarla. También
            revisa los textos de las plantillas de mensajes que escribe el
            personal.
          </td>
          <td>
            Estados Unidos. Anthropic puede procesar las solicitudes en otros
            países donde opera.
          </td>
        </tr>
        <tr>
          <td>Meta Platforms, Inc. (WhatsApp Business Platform)</td>
          <td>Envío y recepción de mensajes de WhatsApp con el número del consultorio.</td>
          <td>Estados Unidos y otros países donde opera Meta</td>
        </tr>
      </tbody>
    </table>
  </div>

  <h2>6. Cuánto tiempo los guardamos</h2>
  <ul>
    <li>
      Los datos de pacientes se guardan mientras el consultorio use la aplicación
      y según lo que el consultorio decida. La historia clínica tiene plazos
      mínimos de conservación que fija la ley (Ley 26.529) y que cumple el
      consultorio.
    </li>
    <li>
      Cuando un consultorio deja de usar la aplicación, le entregamos sus datos si
      los pide y después los eliminamos dentro de los
      30 días siguientes.
    </li>
    <li>Los datos de una cuenta del personal se eliminan cuando se da de baja la cuenta.</li>
    <li>
      Las copias de seguridad y los registros técnicos se borran solos cuando
      vencen sus plazos de rotación.
    </li>
  </ul>

  <h2>7. Seguridad</h2>
  <ul>
    <li>Todas las conexiones van cifradas (HTTPS).</li>
    <li>Los datos se guardan cifrados en los discos de Cloudflare.</li>
    <li>Los datos de cada consultorio están separados de los de los demás.</li>
    <li>
      Solo accede el personal que el consultorio autoriza, con los permisos de su
      rol. underthing accede a datos de un consultorio solo cuando hace falta para
      dar soporte o resolver un problema.
    </li>
    <li>Guardamos secreto sobre los datos que tratamos, como exige el artículo 10 de la Ley 25.326.</li>
  </ul>

  <h2>8. Tus derechos</h2>
  <p>
    Podés pedir acceso a tus datos, que se rectifiquen, se actualicen o se
    eliminen.
  </p>
  <ul>
    <li>
      <strong>Si sos paciente</strong>, pedíselo a tu consultorio, que es quien
      decide sobre tus datos. También podés escribirnos: le pasamos tu pedido al
      consultorio y lo ayudamos a cumplirlo.
    </li>
    <li>
      <strong>Si sos parte del personal de un consultorio</strong>, pedíselo al
      administrador de tu consultorio o escribinos directamente.
    </li>
  </ul>
  <p>
    Para escribirnos: ${contact("es")}. Vamos a pedirte lo necesario para
    confirmar que sos la persona titular de los datos. El acceso se responde
    dentro de los 10 días corridos y la rectificación o supresión dentro de los 5
    días hábiles (artículos 14 y 16 de la Ley 25.326). La supresión puede no
    alcanzar datos que el consultorio deba conservar por ley, como la historia
    clínica. Para pedir que se eliminen tus datos, mirá también las
    <a href="${ROUTES.deletion.es}">instrucciones de eliminación de datos</a>.
  </p>
  <p>
    Si sos paciente y no querés recibir más mensajes que inicie el consultorio
    por WhatsApp, decíselo por el mismo chat o al consultorio.
  </p>

  <h2>9. Autoridad de control</h2>
  <p>
    El titular de los datos personales tiene la facultad de ejercer el derecho de
    acceso a los mismos en forma gratuita a intervalos no inferiores a seis meses,
    salvo que se acredite un interés legítimo al efecto conforme lo establecido en
    el artículo 14, inciso 3 de la Ley N° 25.326. La Agencia de Acceso a la
    Información Pública, en su carácter de Órgano de Control de la Ley N° 25.326,
    tiene la atribución de atender las denuncias y reclamos que interpongan
    quienes resulten afectados en sus derechos por incumplimiento de las normas
    vigentes en materia de protección de datos personales.
    (<a href="https://www.argentina.gob.ar/aaip">argentina.gob.ar/aaip</a>)
  </p>

  <h2>10. Menores de edad</h2>
  <p>
    Los consultorios pueden atender a menores. Sus datos los carga el consultorio
    y los manejan sus padres, madres o representantes legales, que pueden ejercer
    los derechos de la sección 8.
  </p>

  <h2>11. Cambios</h2>
  <p>
    Si cambiamos esta política, publicamos la nueva versión acá con su fecha. Si
    el cambio es importante, se lo avisamos antes a los consultorios.
  </p>

  <h2>12. Contacto</h2>
  <p>
    ${LEGAL.name} (underthing), CUIT ${LEGAL.cuit}. ${contact("es")}.
  </p>
  `,
};

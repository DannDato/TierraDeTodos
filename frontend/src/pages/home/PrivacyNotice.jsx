import { Link, useNavigate } from 'react-router-dom';
import { Mail } from 'lucide-react';
import Footer from '../../components/home/Footer';
import Navbar from '../../components/home/Navbar';
import Button from '../../elements/Button';

const sections = [
  [
    "alcance",
    "Alcance del aviso",
    "Este aviso describe el tratamiento de datos personales en la aplicación web de Tierra de Todos y en su launcher de escritorio, TDTL. Se aplica al registro, el inicio de sesión, el uso de las funciones de la comunidad, la instalación del juego y la atención de reportes.",
    "La página pública se puede consultar sin iniciar sesión. Las funciones de cuenta, como el perfil, las comunidades, el progreso y los tickets, usan información asociada a tu cuenta."
  ],
  [
    "registro",
    "Registro, contraseña y correo",
    "El registro solicita un nombre de usuario, una dirección de correo electrónico y una contraseña. El sistema asigna un identificador y un folio a la cuenta para asociar tu perfil, la edición en la que participas y tu actividad.",
    "La contraseña se guarda como un hash generado con bcrypt. El correo se usa para verificar accesos desde dispositivos nuevos, enviar códigos y tramitar la recuperación de la contraseña. Estos códigos y enlaces sirven para completar la acción que solicitaste y tienen una vigencia limitada.",
    "Puedes consultar tus datos en Perfil y cambiar los campos que tengan edición disponible. Si necesitas corregir un dato que no puedes editar, puedes iniciar una consulta por los canales descritos en la sección de derechos."
  ],
  [
    "sesiones",
    "Dispositivos, sesiones y seguridad",
    "En los registros de acceso pueden aparecer tu dirección IP, el identificador técnico del navegador o la aplicación que se conecta, un identificador de dispositivo, su estado de autorización y la fecha del primer o último acceso. Estos datos se usan para reconocer dispositivos, solicitar verificaciones y permitir que revises o cierres sesiones.",
    "En determinados accesos, el backend consulta la dirección IP en ipapi.is para obtener, cuando hay datos disponibles, el país, la ciudad, la zona horaria, coordenadas aproximadas y datos de la red o proveedor. Las coordenadas se estiman con la IP.",
    "Desde Perfil puedes revisar los dispositivos registrados y cerrar sus sesiones. El cierre de sesión y la cancelación de datos de cuenta son operaciones distintas."
  ],
  [
    "actividad",
    "Perfil, progreso, comunidades y reportes",
    "El perfil puede relacionar tu usuario con un nombre visible, avatar, credencial, estadísticas, metas, logros y emblemas. Si participas en una comunidad, también se registran la pertenencia, el rol dentro de ella y las solicitudes que envías. Parte de la información de perfil o comunidad se muestra en las pantallas de jugadores o comunidades según la función utilizada.",
    "Un ticket asocia el usuario que lo envía con su asunto, estado y conversación. El personal con acceso a soporte o moderación puede consultar los mensajes para responder y dar seguimiento. Si incluyes voluntariamente capturas, enlaces o registros, ese contenido se procesa como parte del reporte.",
    "Los registros técnicos y administrativos pueden asociar eventos de acceso o soporte con una cuenta para ayudar a diagnosticar fallos y dar seguimiento a operaciones del servicio."
  ],
  [
    "vinculacion",
    "Google, Twitch y cuentas vinculadas",
    "Si eliges acceso con Google o Twitch, el proveedor autentica tu cuenta y devuelve un identificador de usuario y, según el proveedor y los permisos concedidos, el correo, el nombre visible y el avatar. Tierra de Todos utiliza esos datos para asociar la identidad externa con la cuenta correcta.",
    "Twitch muestra los permisos solicitados en su pantalla de autorización. Puedes revisar allí el alcance antes de continuar y administrar el acceso concedido desde la configuración de tu cuenta del proveedor.",
    "Al autorizar TDTL desde el navegador, la web entrega un código temporal al launcher en tu equipo para que complete el acceso. La sesión del navegador y la del launcher se guardan por separado."
  ],
  [
    "tdtl",
    "Datos y archivos en TDTL",
    "TDTL conserva en el equipo preferencias como el último perfil usado, el modo de pantalla, la memoria y la configuración gráfica. Cuando el almacenamiento protegido de Electron está disponible, se usa para guardar la sesión local.",
    "Al elegir un perfil, TDTL consulta el manifiesto a la API. Para Calidad puede enviar la variante solicitada, como AMD o NVIDIA. La detección de la gráfica se usa localmente para elegir esa variante.",
    "Java, Forge, el ZIP visual, los mods, las configuraciones y los registros de arranque se guardan en el equipo. Si abres un ticket desde TDTL, el launcher abre la web. Revisa y elimina de cualquier registro o captura que adjuntes las contraseñas, los códigos y otros datos que no sean necesarios."
  ],
  [
    "terceros",
    "Proveedores, descargas y publicidad",
    "El servicio utiliza proveedores de correo para enviar verificaciones y recuperación de cuenta, y servicios de infraestructura y alojamiento para servir la web y los archivos del juego. Las descargas pueden proceder del almacenamiento de Tierra de Todos en Cloudflare R2 o de fuentes de distribución como Forge, Adoptium y Modrinth, según el archivo.",
    "Al visitar un recurso externo o descargar un archivo, el proveedor de ese recurso recibe los datos técnicos de la conexión necesarios para responder, como la dirección IP. Los servicios de acceso de Google y Twitch tienen sus propias políticas para las operaciones que procesan.",
    "La web incluye Google AdSense y el servicio de inicio de sesión de Google. Esos servicios pueden utilizar cookies u otros identificadores del navegador según su configuración. Puedes gestionar las cookies de terceros desde las preferencias de privacidad de tu navegador."
  ],
  [
    "conservacion",
    "Sesiones, archivos locales y conservación",
    "El navegador usa almacenamiento local para conservar el acceso a la cuenta y datos de interfaz como el usuario o el avatar. También usa almacenamiento de sesión para pasos temporales, como continuar hacia Tickets después de iniciar sesión.",
    "Puedes cerrar sesiones en Perfil y borrar los datos locales desde tu navegador. En TDTL puedes cerrar sesión y eliminar una instalación desde Ajustes. Eliminar una instalación afecta los archivos locales de ese perfil, incluidos sus mundos locales. Estas acciones no tramitan por sí solas la cancelación de datos que estén en el servidor.",
    "Si necesitas saber durante cuánto tiempo se conserva un dato concreto, indica si se trata de un registro de acceso, un ticket, información del perfil u otra categoría en tu consulta de privacidad."
  ],
  [
    "derechos",
    "Derechos ARCO y consultas de privacidad",
    "Acceso te permite solicitar información sobre tus datos. Rectificación permite pedir que se corrijan datos inexactos o desactualizados. Cancelación permite pedir su supresión cuando proceda. Oposición permite solicitar que deje de realizarse un tratamiento en los casos aplicables.",
    "Para iniciar una consulta en Tickets, escribe «Privacidad» como asunto. Indica el nombre de usuario asociado, qué derecho o gestión quieres solicitar, cuáles son los datos que quieres revisar y por qué medio pueden responderte. Si pides una rectificación, describe el dato actual y la corrección solicitada.",
    "Si el equipo necesita comprobar tu identidad o la representación de otra persona, solicita instrucciones para entregar la documentación por un medio adecuado. Evita enviar identificaciones completas, contraseñas o códigos en el primer mensaje.",
    "También puedes consultar mediante Tickets cómo limitar el uso de un dato, retirar un permiso o revocar un consentimiento cuando corresponda."
  ],
  [
    "cambios",
    "Cambios al aviso",
    "Las actualizaciones de este aviso se publicarán en esta misma página. Consulta esta versión para revisar los datos tratados, sus finalidades y los medios de atención disponibles."
  ]
];

export default function PrivacyNotice() {
  const navigate = useNavigate();

  return (
    <>
      <div className="[&>header]:bg-[var(--black-color)]/90">
        <Navbar />
      </div>
      <main className="min-h-screen bg-[var(--white-color)] text-[var(--black-color)]">
        <header className="px-5 pb-8 pt-28 text-center sm:pb-12 sm:pt-32">
          <div className="mx-auto max-w-3xl">
            <h1 className="text-3xl font-extrabold tracking-tight sm:text-5xl">Aviso de privacidad</h1>
            <div className="mx-auto mt-3 h-1 w-12 rounded-full bg-[var(--secondary-color)]" />
            <p className="mt-4 text-sm text-[var(--ins-text-dark)] sm:text-base">Qué datos usan Tierra de Todos y TDTL, para qué sirven y cómo puedes solicitar su revisión.</p>
          </div>
        </header>
        <div className="mx-auto grid max-w-6xl items-start gap-6 px-5 pb-14 sm:px-8 sm:pb-20 lg:grid-cols-[14rem_minmax(0,1fr)]">
          <nav aria-label="Contenido del aviso" className="rounded-2xl border border-black/10 bg-white/25 p-3 lg:sticky lg:top-28">
            <ul className="flex flex-wrap gap-1.5 lg:flex-col">
              {sections.map(([id, title]) => (
                <li key={id}>
                  <a href={'#' + id} className="block rounded-xl px-3 py-2 text-sm font-medium text-[var(--ins-text-dark)] transition-colors hover:bg-black/5 hover:text-[var(--hover-secondary)]">
                    {title}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <div className="min-w-0 space-y-5">
            {sections.map(([id, title, ...paragraphs]) => (
              <section key={id} id={id} aria-labelledby={id + '-title'} className="scroll-mt-28 rounded-3xl border border-black/10 bg-white/25 p-5 sm:p-6">
                <h2 id={id + '-title'} className="text-xl font-extrabold sm:text-2xl">{title}</h2>
                <div className="mb-4 mt-2 h-0.5 w-8 rounded-full bg-[var(--secondary-color)]" />
                <div className="max-w-[75ch] space-y-3 text-sm leading-relaxed text-[var(--ins-text-dark)] sm:text-base">
                  {paragraphs.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
                </div>
              </section>
            ))}
            <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-black/10 bg-white/25 p-5">
              <Button className="bg-[var(--hover-secondary)]! hover:brightness-90" onClick={() => navigate('/tickets')}>
                <Mail size={17} aria-hidden="true" /> Consultar por privacidad
              </Button>
              <Link to="/faq" className="text-sm font-semibold text-[var(--hover-secondary)] underline-offset-4 hover:underline">Ir a la FAQ</Link>
            </div>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}

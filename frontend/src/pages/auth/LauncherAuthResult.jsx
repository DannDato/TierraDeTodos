import { useSearchParams } from 'react-router-dom';
import Button from '../../elements/Button';
import LauncherAuthLayout from './LauncherAuthLayout';

const messages = {
  success: ['Sesión iniciada', 'Ya puedes cerrar esta pestaña y volver al launcher.'],
  verification: ['Verifica tu dispositivo', 'Ya puedes cerrar esta pestaña. Ingresa en el launcher el código que enviamos a tu correo.'],
  error: ['No se pudo continuar', 'Regresa al launcher para iniciar una nueva solicitud.'],
};

export default function LauncherAuthResult() {
  const [params] = useSearchParams();
  const status = params.get('estado');
  const [title, message] = Object.hasOwn(messages, status) ? messages[status] : messages.error;
  return (
    <LauncherAuthLayout title={title}>
      <p>{message}</p>
      {status === 'success' && <Button href="/" fullWidth>Ir al inicio</Button>}
    </LauncherAuthLayout>
  );
}

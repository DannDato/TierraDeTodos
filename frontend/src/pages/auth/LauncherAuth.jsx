import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import Button from '../../elements/Button';
import LauncherAuthLayout from './LauncherAuthLayout';
import api from '../../api/axios';

export const launcherRequestKey = 'tdtLauncherAuth';
const noncePattern = /^[A-Za-z0-9_-]{43}$/;

function readRequest(search) {
  const params = new URLSearchParams(search);
  const state = params.get('state') ?? '';
  const challenge = params.get('challenge') ?? '';
  const port = params.get('port') ?? '';
  if (!noncePattern.test(state) || !noncePattern.test(challenge) ||
      !/^\d{1,5}$/.test(port) || Number(port) < 1024 || Number(port) > 65535) return null;
  return { state, challenge, port };
}

export default function LauncherAuth() {
  const { search } = useLocation();
  const navigate = useNavigate();
  const query = search || sessionStorage.getItem(launcherRequestKey) || '';
  const request = readRequest(query);
  const signedIn = Boolean(localStorage.getItem('token'));
  const [busy, setBusy] = useState(false);
  const [returnUrl, setReturnUrl] = useState('');
  const [error, setError] = useState('');

  async function approve() {
    sessionStorage.setItem(launcherRequestKey, query);
    setBusy(true);
    setError('');
    try {
      const { data } = await api.post('/auth/launcher/authorize', { challenge: request.challenge });
      if (typeof data?.code !== 'string' || !noncePattern.test(data.code)) throw new Error();
      const callback = new URL('/tdtl-auth', 'http://127.0.0.1:' + request.port);
      callback.search = new URLSearchParams({ code: data.code, state: request.state });
      sessionStorage.removeItem(launcherRequestKey);
      setReturnUrl(callback.href);
      window.location.replace(callback.href);
    } catch (failure) {
      setError(failure.response?.data?.message || 'No se pudo autorizar el launcher. Inténtalo de nuevo.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <LauncherAuthLayout title="Autorizar el launcher">
      {!request ? <p>Abre una solicitud nueva desde el launcher.</p> : returnUrl ? (
        <Button href={returnUrl} fullWidth>Volver al launcher</Button>
      ) : signedIn ? (
        <>
          <p>Autoriza a TierraDeTodos Launcher a usar tu cuenta si abriste esta página desde la aplicación.</p>
          <Button fullWidth disabled={busy} onClick={approve} className="disabled:scale-100 disabled:opacity-60">
            {busy ? 'Autorizando…' : 'Autorizar launcher'}
          </Button>
        </>
      ) : (
        <>
          <p>Inicia sesión con tu cuenta de TierraDeTodos para continuar en el launcher.</p>
          <Button fullWidth onClick={() => {
            sessionStorage.setItem(launcherRequestKey, query);
            navigate('/login');
          }}>
            Iniciar sesión
          </Button>
        </>
      )}
      {error && <p className="text-sm font-semibold text-red-800" role="alert">{error}</p>}
    </LauncherAuthLayout>
  );
}

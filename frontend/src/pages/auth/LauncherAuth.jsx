import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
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
    <main className="min-h-screen grid place-items-center p-6 bg-black">
      <section className="w-full max-w-md rounded-3xl bg-[var(--white-color)] p-8 text-black shadow-xl">
        <h1 className="mb-4 text-2xl font-bold">Continuar en TierraDeTodos Launcher</h1>
        {!request ? <p>Abre una solicitud nueva desde el launcher.</p> : returnUrl ? (
          <a href={returnUrl} className="font-bold underline">Volver al launcher</a>
        ) : signedIn ? (
          <>
            <p className="mb-4">Confirma el acceso si acabas de abrir esta página desde tu launcher.</p>
            <button type="button" disabled={busy} onClick={approve} className="rounded-xl bg-[var(--secondary-color)] px-5 py-3 font-bold text-white">
              {busy ? 'Autorizando…' : 'Autorizar launcher'}
            </button>
          </>
        ) : (
          <Link to="/login" onClick={() => sessionStorage.setItem(launcherRequestKey, query)} className="font-bold underline">
            Iniciar sesión en TierraDeTodos
          </Link>
        )}
        {error && <p className="mt-4 font-semibold text-red-800" role="alert">{error}</p>}
      </section>
    </main>
  );
}

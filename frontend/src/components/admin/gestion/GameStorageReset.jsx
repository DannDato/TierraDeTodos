import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import AlertModal from '../../../elements/AlertModal';
import api from '../../../api/axios';

const endpoint = '/admin/game-versions/storage-reset';

export default function GameStorageReset({ disabled, onReset }) {
  const [preview, setPreview] = useState(null);
  const [step, setStep] = useState(0);
  const [phrase, setPhrase] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function prepare() {
    if (busy || disabled) return;
    setBusy(true);
    setMessage('');
    setError('');
    try {
      const { data } = await api.post(endpoint + '/preview');
      setPreview(data);
      setPhrase('');
      setStep(1);
    } catch (failure) {
      setError(failure.response?.data?.message || 'No se pudo consultar el almacenamiento.');
    } finally { setBusy(false); }
  }

  function cancel() {
    if (!busy) { setStep(0); setPhrase(''); setPreview(null); }
  }

  async function reset() {
    if (busy || step !== 2 || phrase !== preview?.phrase) return;
    setBusy(true);
    setError('');
    try {
      const { data } = await api.post(endpoint, { nonce: preview.nonce, phrase }, { timeout: 300_000 });
      setMessage('Almacenamiento vaciado. Se eliminaron ' + data.deleted + ' archivos.');
      onReset();
    } catch (failure) {
      setError(failure.response?.data?.message || 'No se pudo confirmar el vaciado. Consulta el estado antes de reintentar.');
      if (failure.response?.data?.recordsCleared) onReset();
    } finally {
      setBusy(false);
      setStep(0);
      setPhrase('');
      setPreview(null);
    }
  }

  return (
    <section className="rounded-xl border border-rose-400/20 p-4 text-[var(--ins-text-white)]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-semibold">Restablecer almacenamiento de TDT</h3>
          <p className="mt-1 text-xs text-[var(--ins-text-gray)]">Elimina archivos y publicaciones de Mods, perfiles y Launcher. Las demás áreas de Tierra de Todos se conservan.</p>
        </div>
        <button type="button" disabled={busy || disabled} onClick={prepare}
          className="inline-flex items-center gap-2 rounded-xl border border-rose-400/40 px-3 py-2 text-sm font-semibold text-rose-300 hover:bg-rose-400/10 disabled:opacity-50">
          <Trash2 size={16} /> {busy ? 'Procesando…' : 'Vaciar almacenamiento'}
        </button>
      </div>
      {message && <p role="status" className="mt-3 text-sm text-emerald-300">{message}</p>}
      {error && <p role="alert" className="mt-3 text-sm text-rose-300">{error}</p>}
      <AlertModal isOpen={step !== 0} type="warning"
        title={step === 1 ? '¿Vaciar almacenamiento de TDT?' : 'Confirmación definitiva'}
        message={step === 1
          ? 'Se eliminarán ' + (preview?.objects ?? 0) + ' archivos de R2, ' + (preview?.mods ?? 0) + ' mods, ' + (preview?.profiles ?? 0) + ' versiones visuales, ' + (preview?.publications ?? 0) + ' publicaciones y ' + (preview?.launchers ?? 0) + ' instaladores registrados.'
          : 'La operación es irreversible y dejará el launcher sin una versión disponible hasta que publiques otra.'}
        confirmText={step === 1 ? 'Continuar' : busy ? 'Eliminando…' : 'Vaciar definitivamente'}
        confirmDisabled={busy || (step === 2 && phrase !== preview?.phrase)}
        onClose={cancel} onConfirm={step === 1 ? () => setStep(2) : reset}>
        {step === 2 && (
          <label className="block text-sm text-[var(--ins-text-white)]">
            Escribe <strong>{preview?.phrase}</strong>
            <input type="text" autoComplete="off" spellCheck={false} value={phrase} onChange={event => setPhrase(event.target.value)}
              disabled={busy} className="mt-2 w-full rounded-xl border border-white/15 bg-black/20 px-3 py-2 text-[var(--ins-text-white)] outline-none focus:border-rose-400" />
          </label>
        )}
      </AlertModal>
    </section>
  );
}

import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import api from '../../../api/axios';

const endpoint = '/admin/game-mods';
const maxSize = 64 * 1024 ** 2;
const sizeFormat = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 1 });

function formatSize(bytes) {
  return bytes >= 1024 ** 2
    ? sizeFormat.format(bytes / 1024 ** 2) + ' MiB'
    : sizeFormat.format(bytes / 1024) + ' KiB';
}

export default function GameModsManagerView() {
  const [mods, setMods] = useState([]);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [uploadStatus, setUploadStatus] = useState('');
  const [changingAvailability, setChangingAvailability] = useState(false);
  const [downloading, setDownloading] = useState(null);
  const [editing, setEditing] = useState(null);
  const [savingDescription, setSavingDescription] = useState(false);
  const [listError, setListError] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [warnings, setWarnings] = useState([]);
  const busy = loading || Boolean(uploadStatus) || changingAvailability || savingDescription;

  useEffect(() => {
    const controller = new AbortController();
    api.get(endpoint, { signal: controller.signal, params: { includeDisabled: true } })
      .then(({ data }) => setMods(data.mods))
      .catch(err => {
        if (!controller.signal.aborted) setListError(err.response?.data?.message || 'No se pudo cargar el catálogo.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  function selectFile(event) {
    const selected = event.target.files[0];
    setError('');
    setNotice('');
    if (selected && (!/\.jar$/i.test(selected.name) || selected.size < 22 || selected.size > maxSize)) {
      event.target.value = '';
      setFile(null);
      setError('Selecciona un archivo .jar válido de hasta 64 MiB.');
      return;
    }
    setFile(selected ?? null);
    if (selected && !name.trim()) setName(selected.name.slice(0, -4).slice(0, 150));
  }

  async function upload(event) {
    event.preventDefault();
    if (busy || !file || !name.trim()) return;
    const form = event.currentTarget;
    const body = new FormData();
    body.append('name', name.trim());
    if (description.trim()) body.append('description', description.trim());
    body.append('file', file);
    setError('');
    setNotice('');
    setWarnings([]);
    setUploadStatus('Subiendo archivo…');
    try {
      const { data } = await api.post(endpoint, body, {
        headers: { 'Content-Type': undefined },
        timeout: 300_000,
        onUploadProgress: ({ loaded, total }) => setUploadStatus(
          !total ? 'Subiendo archivo…' : loaded >= total
            ? 'Validando JAR y guardando en R2…'
            : 'Subiendo archivo… ' + Math.floor(loaded / total * 100) + '%'
        ),
      });
      setMods(current => [data.mod, ...current]);
      form.reset();
      setFile(null);
      setName('');
      setDescription('');
      setNotice('JAR de Forge validado y agregado al catálogo.');
      setWarnings(data.warnings ?? []);
    } catch (failure) {
      setError(failure.response?.data?.message || 'No se pudo subir el mod.');
    } finally {
      setUploadStatus('');
    }
  }

  async function saveDescription(event) {
    event.preventDefault();
    if (busy || !editing) return;
    setSavingDescription(true);
    setError('');
    setNotice('');
    try {
      const { data } = await api.patch(endpoint + '/' + editing.id + '/description', { description: editing.description });
      setMods(current => current.map(mod => mod.id === editing.id ? { ...mod, description: data.description } : mod));
      setEditing(null);
      setNotice('Descripción guardada.');
    } catch (failure) {
      setError(failure.response?.data?.message || 'No se pudo guardar la descripción.');
    } finally {
      setSavingDescription(false);
    }
  }

  async function changeAvailability(mod) {
    if (busy) return;
    setChangingAvailability(true);
    setError('');
    setNotice('');
    try {
      const { data } = await api.patch(endpoint + '/' + mod.id + '/availability', { enabled: !mod.enabled });
      setMods(current => current.map(item => item.id === mod.id ? data.mod : item));
      setNotice(data.mod.enabled
        ? 'Mod habilitado para próximas publicaciones.'
        : 'Mod deshabilitado para próximas publicaciones.');
    } catch (failure) {
      setError(failure.response?.data?.message || 'No se pudo cambiar el estado del mod.');
    } finally {
      setChangingAvailability(false);
    }
  }

  async function download(mod) {
    if (downloading) return;
    setDownloading(mod.id);
    setError('');
    try {
      const { data } = await api.get(endpoint + '/' + mod.id + '/download');
      const link = document.createElement('a');
      link.href = data.url;
      link.download = mod.fileName;
      link.referrerPolicy = 'no-referrer';
      link.click();
    } catch (failure) {
      setError(failure.response?.data?.message || 'No se pudo preparar la descarga.');
    } finally {
      setDownloading(null);
    }
  }

  return (
    <section className="space-y-6 text-[var(--ins-text-white)]">
      <div>
        <h2 className="text-xl font-bold">Mods</h2>
        <p className="mt-1 text-sm text-[var(--ins-text-gray)]">Sube archivos JAR y prepara el catálogo para futuras versiones.</p>
      </div>
      <form onSubmit={upload} className="@container" aria-busy={Boolean(uploadStatus)}>
        <div className="grid items-end gap-4 @lg:grid-cols-2 @3xl:grid-cols-[1fr_1fr_auto]">
          <label className="block min-w-0 text-sm font-semibold">
            Nombre del mod
            <input type="text" value={name} onChange={event => setName(event.target.value)}
              maxLength={150} disabled={busy} required placeholder="Ej. Iluminación dinámica"
              className="mt-2 block w-full rounded-xl border border-white/15 bg-black/20 px-3 py-2" />
          </label>
          <label className="block min-w-0 text-sm font-semibold">
            Archivo .jar
            <input type="file" accept=".jar" onChange={selectFile} disabled={busy} required
              className="mt-2 block w-full rounded-xl border border-white/15 bg-black/20 px-3 py-2 file:mr-3 file:cursor-pointer file:font-semibold [color-scheme:dark]" />
          </label>
          <label className="col-span-full block min-w-0 text-sm font-semibold @3xl:row-start-2">
            Descripción <span className="font-normal text-[var(--ins-text-gray)]">(opcional)</span>
            <textarea value={description} onChange={event => setDescription(event.target.value)}
              maxLength={500} rows={2} disabled={busy} placeholder="¿Qué agrega o cambia este mod?"
              className="mt-2 block w-full resize-y rounded-xl border border-white/15 bg-black/20 px-3 py-2" />
          </label>
          <button type="submit" disabled={busy || !file || !name.trim()}
            className="justify-self-start rounded-xl bg-[var(--secondary-color)] px-4 py-2 text-sm font-bold text-black disabled:opacity-50">
            Subir mod
          </button>
        </div>
      </form>

      {(loading || uploadStatus || notice) && (
        <p role="status" className="text-sm">{uploadStatus || notice || 'Cargando mods…'}</p>
      )}
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      {warnings.length > 0 && (
        <ul className="space-y-1 text-sm text-amber-300">
          {warnings.map(warning => <li key={warning}>{warning}</li>)}
        </ul>
      )}
      {listError && <p role="alert" className="text-sm text-red-300">{listError}</p>}
      {!loading && !listError && !mods.length && (
        <p className="text-sm text-[var(--ins-text-gray)]">Todavía no hay mods en el catálogo.</p>
      )}
      <ul className="divide-y divide-white/10">
        {mods.map(mod => (
          <li key={mod.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2 break-words font-semibold">
                {mod.name}
                {!mod.enabled && <span className="rounded-md bg-white/10 px-2 py-0.5 text-xs font-normal text-[var(--ins-text-gray)]">Deshabilitado</span>}
              </p>
              <p className="break-all text-sm text-[var(--ins-text-gray)]">{mod.fileName} · {formatSize(mod.sizeBytes)}</p>
              {mod.description && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-[var(--ins-text-gray)]">{mod.description}</p>}
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={Boolean(downloading)} onClick={() => download(mod)}
                aria-label={'Descargar ' + mod.name}
                className="flex items-center gap-2 rounded-xl border border-white/15 px-3 py-2 text-sm disabled:opacity-50">
                <Download size={15} aria-hidden="true" /> {downloading === mod.id ? 'Preparando…' : 'Descargar'}
              </button>
              <button type="button" disabled={busy} onClick={() => setEditing({ id: mod.id, description: mod.description ?? '' })}
                className="rounded-xl border border-white/15 px-3 py-2 text-sm disabled:opacity-50">
                Editar descripción
              </button>
              <button type="button" onClick={() => changeAvailability(mod)} disabled={busy}
                className="rounded-xl border border-white/15 px-3 py-2 text-sm disabled:opacity-50">
                {mod.enabled ? 'Deshabilitar' : 'Habilitar'}
              </button>
            </div>
            {editing?.id === mod.id && (
              <form onSubmit={saveDescription} className="w-full space-y-2">
                <label className="block text-sm font-semibold">
                  Descripción de {mod.name}
                  <textarea value={editing.description} disabled={busy} rows={2} maxLength={500}
                    onChange={event => setEditing(current => ({ ...current, description: event.target.value }))}
                    className="mt-2 block w-full resize-y rounded-xl border border-white/15 bg-black/20 px-3 py-2" />
                </label>
                <div className="flex flex-wrap gap-2">
                  <button type="submit" disabled={busy} className="rounded-xl bg-[var(--secondary-color)] px-3 py-2 text-sm font-bold text-black disabled:opacity-50">
                    {savingDescription ? 'Guardando…' : 'Guardar'}
                  </button>
                  <button type="button" disabled={busy} onClick={() => setEditing(null)} className="rounded-xl border border-white/15 px-3 py-2 text-sm disabled:opacity-50">
                    Cancelar
                  </button>
                </div>
              </form>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

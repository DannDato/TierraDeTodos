import { useEffect, useState } from 'react';
import { ChevronDown, Trash2 } from 'lucide-react';
import axios from 'axios';
import Switch from '../../../elements/Switch';
import AlertModal from '../../../elements/AlertModal';
import ReleaseAssetField from './ReleaseAssetField';
import api from '../../../api/axios';

const endpoint = '/admin/game-versions/publication';
const labels = { calidad: 'Calidad', equilibrado: 'Equilibrado', rendimiento: 'Rendimiento',
  calidad_amd: 'Calidad · AMD', calidad_nvidia: 'Calidad · NVIDIA',
};
const field = 'mt-2 block min-h-11 w-full rounded-xl border border-white/15 bg-black/20 px-3 py-2 text-[var(--ins-text-white)] outline-none focus:border-[var(--secondary-color)]';

const summary = 'flex cursor-pointer list-none items-center gap-3 px-4 py-3 text-sm font-semibold hover:bg-white/5 [&::-webkit-details-marker]:hidden';

function suggestVersion(versions) {
  const parts = versions.filter(value => /^\d+\.\d+\.\d+$/.test(value ?? ''))
    .map(value => value.split('.').map(Number))
    .sort((a, b) => b[0] - a[0] || b[1] - a[1] || b[2] - a[2])[0];
  return parts && parts[2] < 999999999 ? [parts[0], parts[1], parts[2] + 1].join('.') : '';
}

export default function GamePublicationForm({ releases, disabled, latestBackground, defaultForgeUrl }) {
  const [publication, setPublication] = useState(null);
  const [history, setHistory] = useState([]);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [mods, setMods] = useState([]);
  const [backgroundUrl, setBackgroundUrl] = useState(null);
  const [forgeUrl, setForgeUrl] = useState(null);
  const [serverAddress, setServerAddress] = useState(null);
  const [menuEnabled, setMenuEnabled] = useState(null);
  const [menuUrl, setMenuUrl] = useState(null);
  const [uploading, setUploading] = useState('');
  const [version, setVersion] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [warnings, setWarnings] = useState([]);

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    Promise.all([api.get(endpoint, options), api.get('/admin/game-mods', options)])
      .then(([current, catalog]) => {
        setPublication(current.data.publication);
        setHistory(current.data.history ?? []);
        setMods(catalog.data.mods);
      })
      .catch(failure => {
        if (!controller.signal.aborted) setLoadError(failure.response?.data?.message || 'No se pudo cargar la publicación o el catálogo. Recarga la sección.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  const visualProfiles = Object.entries(labels)
    .map(([profile, label]) => ({ label, release: releases.find(row => row.profile === profile) }))
    .filter(({ release }) => release);
  const draft = version ?? suggestVersion([publication?.version, ...releases.map(row => row.version)]);
  const busy = disabled || loading || saving || Boolean(uploading);
  async function uploadBackground(file) {
    if (busy) return;
    if (!file.size || file.size > 8 * 1024 ** 2) {
      setError('Selecciona un PNG o JPG de hasta 8 MiB.');
      return;
    }
    setError('');
    setUploading('Subiendo fondo…');
    const body = new FormData();
    body.append('file', file);
    try {
      const { data } = await api.post('/admin/game-versions/assets/background', body, {
        headers: { 'Content-Type': undefined },
        timeout: 300_000,
      });
      setBackgroundUrl(data.url);
    } catch (failure) {
      setError(failure.response?.data?.message || 'No se pudo subir el fondo.');
    } finally {
      setUploading('');
    }
  }

  async function uploadForge(file) {
    if (busy) return;
    setError('');
    setUploading('Subiendo Forge…');
    try {
      const header = new DataView(await file.slice(0, 4).arrayBuffer());
      if (!/\.jar$/i.test(file.name) || file.size < 22 || header.getUint32(0) !== 0x504b0304) {
        setError('Selecciona un instalador de Forge en formato JAR.');
        return;
      }
      const { data } = await api.post('/admin/game-versions/assets/forge', { name: file.name, size: file.size });
      await axios.put(data.uploadUrl, file, {
        headers: { 'Content-Type': data.contentType, 'If-None-Match': '*' },
        onUploadProgress: ({ loaded }) => setUploading('Subiendo Forge… ' + Math.min(100, Math.floor(loaded / file.size * 100)) + '%'),
      });
      setForgeUrl(data.url);
    } catch (failure) {
      setError(failure.response?.data?.message || 'No se pudo subir el instalador de Forge.');
    } finally {
      setUploading('');
    }
  }

  async function uploadMenu(file) {
    if (busy) return;
    if (!/\.zip$/i.test(file.name) || file.size < 22 || file.size > 64 * 1024 ** 2) {
      setError('Selecciona un ZIP de hasta 64 MiB.');
      return;
    }
    setError('');
    setUploading('Subiendo configuración de FancyMenu…');
    try {
      const { data } = await api.post('/admin/game-versions/assets/fancy-menu', { size: file.size });
      await axios.put(data.uploadUrl, file, {
        headers: { 'Content-Type': data.contentType, 'If-None-Match': '*' },
        onUploadProgress: ({ loaded }) => setUploading('Subiendo FancyMenu… ' + Math.min(100, Math.floor(loaded / file.size * 100)) + '%'),
      });
      setMenuUrl(data.url);
    } catch (failure) {
      setError(failure.response?.data?.message || 'No se pudo subir la configuración de FancyMenu.');
    } finally {
      setUploading('');
    }
  }

  async function publish(event) {
    event.preventDefault();
    if (busy || loadError || !visualProfiles.length) return;
    setSaving(true);
    setError('');
    setNotice('');
    setWarnings([]);
    try {
      const { data } = await api.post(endpoint, {
        version: draft.trim(),
        fancyMenuEnabled: menuEnabled ?? publication?.fancyMenuEnabled ?? false,
        ...(menuUrl !== null ? { fancyMenuConfigUrl: menuUrl.trim() } : {}),
        ...(backgroundUrl !== null ? { backgroundUrl: backgroundUrl.trim() } : {}),
        ...(forgeUrl !== null ? { forgeUrl: forgeUrl.trim() } : {}),
        ...(serverAddress !== null ? { serverAddress: serverAddress.trim() } : {}),
      });
      setPublication(data);
      setHistory(current => [{ id: data.id, version: data.version, createdAt: data.createdAt }, ...current]);
      setMenuEnabled(null);
      setMenuUrl(null);
      setWarnings([...new Set(data.warnings ?? [])]);
      setBackgroundUrl(null);
      setForgeUrl(null);
      setServerAddress(null);
      api.get('/admin/game-mods').then(({ data: updated }) => setMods(updated.mods)).catch(() => {});
      setVersion(null);
      setNotice('Manifiesto ' + data.version + ' publicado para todos los perfiles existentes.');
    } catch (failure) {
      setError(failure.response?.data?.message || 'No se pudo publicar el manifiesto.');
    } finally {
      setSaving(false);
    }
  }

  async function deletePublication() {
    if (!pendingDelete || busy) return;
    const id = pendingDelete.id;
    setPendingDelete(null);
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await api.delete(endpoint + '/' + id);
      setHistory(current => current.filter(item => item.id !== id));
      setNotice('Publicación anterior eliminada.');
    } catch (failure) {
      setError(failure.response?.data?.message || 'No se pudo eliminar la publicación.');
    } finally {
      setSaving(false);
    }
  }
  if (!releases.length && !history.length) return null;
  return (
    <form className="@container space-y-4 rounded-2xl border border-white/10 bg-black/20 p-4" onSubmit={publish}>
      {releases.length > 0 && <>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="font-bold">Manifiesto común</h3>
        {publication && <p className="mt-1 text-xs text-[var(--ins-text-gray)]">Última publicación · {publication.version}</p>}
      </div>
      <div className="flex flex-wrap items-start gap-4">
        <label className="min-w-0 max-w-full flex-[1_1_8rem] text-sm font-semibold @lg:grow-0">
          Versión a publicar
          <input className={field} value={draft} onChange={event => setVersion(event.target.value)}
            maxLength={32} placeholder="4.0.0" required disabled={busy} />
        </label>
        <div className="flex min-w-0 max-w-full flex-[3_1_17rem] flex-wrap items-start gap-3 [&>div]:min-w-0 [&>div]:flex-[1_1_11rem]">
          <ReleaseAssetField title="Fondo del launcher y del juego" value={backgroundUrl ?? publication?.backgroundUrl ?? ''}
            onChange={setBackgroundUrl} onUpload={uploadBackground} accept=".png,.jpg,.jpeg" disabled={busy}
            placeholder="PNG o JPG, hasta 8 MiB">
            {latestBackground && latestBackground !== (backgroundUrl ?? publication?.backgroundUrl) && (
              <button type="button" disabled={busy} className="rounded-lg border border-white/15 px-3 py-1.5 text-xs disabled:opacity-50"
                onClick={() => setBackgroundUrl(latestBackground)}>Usar último fondo de R2</button>
            )}
          </ReleaseAssetField>
          {(backgroundUrl ?? publication?.backgroundUrl) && (
            <img className="mt-6 aspect-video w-24 max-w-full shrink-0 rounded-lg object-cover"
              src={backgroundUrl ?? publication.backgroundUrl} alt="Vista previa del fondo" />
          )}
        </div>
        <div className="min-w-0 max-w-full flex-[2_1_12rem]">
          <p className="mb-2 text-sm font-semibold">Perfiles incluidos</p>
          <ul className="flex flex-wrap gap-2">
            {visualProfiles.map(({ label, release }) => (
              <li key={release.profile} className="rounded-lg bg-white/5 px-3 py-2 text-sm">{label} · {release.version}</li>
            ))}
          </ul>
        </div>
      </div>
      <details className="group rounded-xl border border-white/10">
        <summary className={summary}>
          <span>Mods habilitados</span>
          <span className="ml-auto text-xs font-normal text-[var(--ins-text-gray)]">{loading ? 'Cargando…' : mods.length}</span>
          <ChevronDown size={16} aria-hidden="true" className="shrink-0 transition-transform group-open:rotate-180" />
        </summary>
        <div className="space-y-2 px-4 pb-3 text-sm">
          <p className="text-[var(--ins-text-gray)]">Se incluirán los mods habilitados. FancyMenu se omite si su switch está apagado.</p>
          {mods.length > 0 && (
            <ul className="grid max-h-48 gap-2 overflow-y-auto @lg:grid-cols-2">
              {mods.map(mod => <li key={mod.id} className="min-w-0 break-words">{mod.name}</li>)}
            </ul>
          )}
        </div>
      </details>
      <details className="group rounded-xl border border-white/10">
        <summary className={summary}>
          <span>Servidor y Forge</span>
          <ChevronDown size={16} aria-hidden="true" className="ml-auto shrink-0 transition-transform group-open:rotate-180" />
        </summary>
        <div className="grid gap-4 px-4 pb-4 @lg:grid-cols-2">
          <label className="block min-w-0 text-sm font-semibold">
            Servidor de Minecraft
            <input className={field} value={serverAddress ?? publication?.serverAddress ?? ''}
              onChange={event => setServerAddress(event.target.value)} placeholder="Conservar la dirección de los perfiles"
              maxLength={255} disabled={busy} autoCapitalize="none" spellCheck={false} />
          </label>
          <ReleaseAssetField title="Instalador de Forge" value={forgeUrl ?? publication?.forgeUrl ?? ''}
            onChange={setForgeUrl} onUpload={uploadForge} accept=".jar" disabled={busy}
            placeholder={defaultForgeUrl || 'URL del instalador de Forge'} />
        </div>
      </details>
      <div className="rounded-xl border border-white/10 p-4 space-y-3">
        <Switch label="Personalizar menú con FancyMenu" checked={menuEnabled ?? publication?.fancyMenuEnabled ?? false}
          onChange={setMenuEnabled} disabled={busy} />
        {(menuEnabled ?? publication?.fancyMenuEnabled) && (
          <ReleaseAssetField title="ZIP de configuración de FancyMenu" value={menuUrl ?? publication?.fancyMenuConfigUrl ?? ''}
            onChange={setMenuUrl} onUpload={uploadMenu} accept=".zip" disabled={busy}
            placeholder="config/fancymenu/ · hasta 64 MiB" />
        )}
        <p className="text-xs text-[var(--ins-text-gray)]">Gestiona FancyMenu y sus dependencias desde Mods. La configuración se aplica a todos los perfiles.</p>
      </div>
      {uploading && <p role="status" className="text-sm">{uploading}</p>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-[var(--ins-text-gray)]">Los ZIP visuales deben contener solo los archivos de su perfil.</p>
        <button type="submit" disabled={busy || Boolean(loadError) || !visualProfiles.length}
          className="rounded-xl bg-[var(--secondary-color)] px-4 py-2 text-sm font-bold text-[var(--ins-text-white)] disabled:opacity-50">
          {saving ? 'Validando y publicando…' : 'Publicar para todos'}
        </button>
      </div>
      </>}
      {(loadError || error) && <p role="alert" className="text-sm text-red-300">{loadError || error}</p>}
      {warnings.length > 0 && (
        <ul className="space-y-1 text-sm text-amber-300">
          {warnings.map(warning => <li key={warning}>{warning}</li>)}
        </ul>
      )}
      {notice && <p role="status" className="text-sm text-[var(--secondary-color)]">{notice}</p>}
      {history.length > 0 && (
        <details className="group rounded-xl border border-white/10">
          <summary className={summary}>
            Historial de publicaciones
            <span className="ml-auto text-xs text-[var(--ins-text-gray)]">{history.length}</span>
            <ChevronDown size={16} className="shrink-0 transition-transform group-open:rotate-180" />
          </summary>
          <ul className="divide-y divide-white/10 px-4 pb-2">
            {history.map(item => (
              <li key={item.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="font-semibold">{item.version}</p>
                  {item.createdAt && <p className="text-xs text-[var(--ins-text-gray)]">{new Date(item.createdAt).toLocaleString('es-MX')}</p>}
                </div>
                {item.id === publication?.id ? <span className="text-xs font-medium text-emerald-300">Vigente</span> : (
                  <button type="button" disabled={busy} onClick={() => setPendingDelete(item)}
                    className="rounded-xl border border-rose-400/30 p-2 text-rose-300 hover:bg-rose-400/10 disabled:opacity-50"
                    aria-label={'Eliminar publicación ' + item.version} title="Eliminar publicación">
                    <Trash2 size={16} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
      <AlertModal isOpen={Boolean(pendingDelete)} type="warning" title="Eliminar publicación anterior"
        message={'Se eliminará el manifiesto ' + (pendingDelete?.version ?? '') + '. Los archivos compartidos seguirán disponibles en R2.'}
        confirmText="Eliminar" onClose={() => setPendingDelete(null)} onConfirm={deletePublication} />
    </form>
  );
}

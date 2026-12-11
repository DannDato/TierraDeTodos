import { useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import axios from 'axios';
import ReleaseAssetField from './ReleaseAssetField';
import api from '../../../api/axios';

const endpoint = '/admin/game-versions/publication';
const labels = { calidad: 'Calidad', equilibrado: 'Equilibrado', rendimiento: 'Rendimiento' };
const field = 'mt-2 block w-full rounded-xl border border-white/15 bg-black/20 px-3 py-2';

const summary = 'flex cursor-pointer list-none items-center gap-3 px-4 py-3 text-sm font-semibold hover:bg-white/5 [&::-webkit-details-marker]:hidden';

function suggestVersion(versions) {
  const parts = versions.filter(value => /^\d+\.\d+\.\d+$/.test(value ?? ''))
    .map(value => value.split('.').map(Number))
    .sort((a, b) => b[0] - a[0] || b[1] - a[1] || b[2] - a[2])[0];
  return parts ? [parts[0], parts[1], parts[2] + 1].join('.') : '';
}

export default function GamePublicationForm({ releases, profiles, disabled, latestBackground, defaultForgeUrl }) {
  const [publication, setPublication] = useState(null);
  const [mods, setMods] = useState([]);
  const [backgroundUrl, setBackgroundUrl] = useState(null);
  const [forgeUrl, setForgeUrl] = useState(null);
  const [serverAddress, setServerAddress] = useState(null);
  const [uploading, setUploading] = useState('');
  const [visuals, setVisuals] = useState({});
  const [version, setVersion] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    Promise.all([api.get(endpoint, options), api.get('/admin/game-mods', options)])
      .then(([current, catalog]) => {
        setPublication(current.data.publication);
        setMods(catalog.data.mods);
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoadError('No se pudo cargar la publicación o el catálogo. Recarga la sección.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  const profileIds = Object.fromEntries(profiles.map(profile => {
    const available = releases.filter(row => row.profile === profile);
    const previous = publication?.profileIds[profile];
    const fallback = available.some(row => row.id === previous)
      ? previous
      : (available.find(row => row.published) ?? available[0])?.id;
    return [profile, visuals[profile] ?? fallback ?? ''];
  }));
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

  async function publish(event) {
    event.preventDefault();
    if (busy || loadError || profiles.length !== 3 || !profiles.every(profile => profileIds[profile])) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const { data } = await api.post(endpoint, {
        version: draft.trim(), profileIds,
        ...(backgroundUrl !== null ? { backgroundUrl: backgroundUrl.trim() } : {}),
        ...(forgeUrl !== null ? { forgeUrl: forgeUrl.trim() } : {}),
        ...(serverAddress !== null ? { serverAddress: serverAddress.trim() } : {}),
      });
      setPublication(data);
      setBackgroundUrl(null);
      setForgeUrl(null);
      setServerAddress(null);
      api.get('/admin/game-mods').then(({ data: updated }) => setMods(updated.mods)).catch(() => {});
      setVersion(null);
      setNotice('Manifiesto ' + data.version + ' publicado para los tres perfiles.');
    } catch (failure) {
      setError(failure.response?.data?.message || 'No se pudo publicar el manifiesto.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="@container space-y-4 rounded-2xl border border-white/10 bg-black/20 p-4" onSubmit={publish}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="font-bold">Manifiesto común</h3>
        {publication && <p className="mt-1 text-xs text-[var(--ins-text-gray)]">Última publicación · {publication.version}</p>}
      </div>
      <div className="grid gap-3 @md:grid-cols-2 @2xl:grid-cols-4">
        <label className="min-w-0 text-sm font-semibold">
          Versión a publicar
          <input className={field} value={draft} onChange={event => setVersion(event.target.value)}
            maxLength={32} placeholder="4.0.0" required disabled={busy} />
        </label>
        {profiles.map(profile => (
          <label key={profile} className="min-w-0 text-sm font-semibold">
            {labels[profile]}
            <select className={field + ' [color-scheme:dark]'} value={profileIds[profile]} required disabled={busy}
              onChange={event => setVisuals(current => ({ ...current, [profile]: Number(event.target.value) }))}>
              <option value="">Selecciona una versión visual</option>
              {releases.filter(row => row.profile === profile).map(row => (
                <option key={row.id} value={row.id}>{row.version}</option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <details className="group rounded-xl border border-white/10">
        <summary className={summary}>
          <span>Mods habilitados</span>
          <span className="ml-auto text-xs font-normal text-[var(--ins-text-gray)]">{loading ? 'Cargando…' : mods.length}</span>
          <ChevronDown size={16} aria-hidden="true" className="shrink-0 transition-transform group-open:rotate-180" />
        </summary>
        <div className="space-y-2 px-4 pb-3 text-sm">
          <p className="text-[var(--ins-text-gray)]">Se incluirán todos los mods habilitados en el catálogo al publicar.</p>
          {mods.length > 0 && (
            <ul className="grid max-h-48 gap-2 overflow-y-auto @lg:grid-cols-2">
              {mods.map(mod => <li key={mod.id} className="min-w-0 break-words">{mod.name}</li>)}
            </ul>
          )}
        </div>
      </details>
      <details className="group rounded-xl border border-white/10">
        <summary className={summary}>
          <span>Fondo del launcher y del juego</span>
          <ChevronDown size={16} aria-hidden="true" className="ml-auto shrink-0 transition-transform group-open:rotate-180" />
        </summary>
        <div className="grid gap-3 px-4 pb-4 @lg:grid-cols-[1fr_10rem]">
          <ReleaseAssetField title="Imagen de fondo" value={backgroundUrl ?? publication?.backgroundUrl ?? ''}
            onChange={setBackgroundUrl} onUpload={uploadBackground} accept=".png,.jpg,.jpeg" disabled={busy}
            placeholder="PNG o JPG, hasta 8 MiB">
            {latestBackground && latestBackground !== (backgroundUrl ?? publication?.backgroundUrl) && (
              <button type="button" disabled={busy} className="rounded-lg border border-white/15 px-3 py-1.5 text-xs disabled:opacity-50"
                onClick={() => setBackgroundUrl(latestBackground)}>Usar último fondo de R2</button>
            )}
          </ReleaseAssetField>
          {(backgroundUrl ?? publication?.backgroundUrl) && (
            <img className="aspect-video w-full rounded-lg object-cover @lg:self-center"
              src={backgroundUrl ?? publication.backgroundUrl} alt="Vista previa del fondo" />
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
      {uploading && <p role="status" className="text-sm">{uploading}</p>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-[var(--ins-text-gray)]">Los ZIP visuales deben contener solo los archivos de su perfil.</p>
        <button type="submit" disabled={busy || Boolean(loadError) || profiles.length !== 3 || !profiles.every(profile => profileIds[profile])}
          className="rounded-xl bg-[var(--secondary-color)] px-4 py-2 text-sm font-bold text-black disabled:opacity-50">
          {saving ? 'Publicando…' : 'Publicar para todos'}
        </button>
      </div>
      {(loadError || error) && <p role="alert" className="text-sm text-red-300">{loadError || error}</p>}
      {notice && <p role="status" className="text-sm text-[var(--secondary-color)]">{notice}</p>}
    </form>
  );
}

import { useEffect, useState } from 'react';
import axios from 'axios';
import api from '../../../api/axios';
import AlertModal from '../../../elements/AlertModal';

const endpoint = '/admin/game-versions';
const versionLabels = ['Mayor', 'Menor', 'Parche'];
const versionPart = /^(0|[1-9][0-9]{0,8})$/;
const profileLabels = { calidad: 'Calidad', equilibrado: 'Equilibrado', rendimiento: 'Rendimiento' };

function ReleaseAssetField({ title, value, onChange, onUpload, accept, placeholder, disabled, required, children }) {
  return (
    <div className="min-w-0 text-sm">
      <label className="block font-semibold">
        {title}
        <input className="mt-2 block w-full rounded-xl border border-white/15 bg-black/20 px-3 py-2" type="url" value={value} placeholder={placeholder}
          onChange={event => onChange(event.target.value)} maxLength={2048} disabled={disabled} required={required} />
      </label>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <label className="cursor-pointer rounded-lg border border-white/15 px-3 py-1.5 text-xs has-[:disabled]:cursor-default has-[:disabled]:opacity-50 focus-within:ring-2">
          Seleccionar archivo
          <input className="sr-only" type="file" accept={accept} aria-label={'Subir ' + title} disabled={disabled}
            onChange={event => {
              const file = event.target.files[0];
              event.target.value = '';
              if (file) onUpload(file);
            }} />
        </label>
        {children}
      </div>
    </div>
  );
}

export default function GameVersionsManagerView() {
  const [releases, setReleases] = useState([]);
  const [profiles, setProfiles] = useState([]);
  const [nextVersions, setNextVersions] = useState({});
  const [versionDraft, setVersionDraft] = useState(null);
  const [profile, setProfile] = useState('');
  const [url, setUrl] = useState(null);
  const [backgroundUrl, setBackgroundUrl] = useState(null);
  const [assets, setAssets] = useState({});
  const [assetError, setAssetError] = useState('');
  const [uploading, setUploading] = useState('');
  const [serverAddress, setServerAddress] = useState('');
  const [forgeUrl, setForgeUrl] = useState('');
  const [defaultForgeUrl, setDefaultForgeUrl] = useState('');
  const [pendingDelete, setPendingDelete] = useState(null);
  const [published, setPublished] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    api.get(endpoint, { signal: controller.signal })
      .then(({ data }) => {
        setReleases(data.releases);
        setProfiles(data.profiles);
        setNextVersions(data.nextVersions);
        setDefaultForgeUrl(data.defaultForgeUrl);
      })
      .catch(err => {
        if (!controller.signal.aborted) setError(err.response?.data?.message || 'No se pudieron cargar las versiones.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    api.get(endpoint + '/assets', { signal: controller.signal })
      .then(({ data }) => setAssets(current => ({ ...data, ...current })))
      .catch(() => {
        if (!controller.signal.aborted) setAssetError('No se pudieron precargar los últimos archivos de R2. Puedes subirlos o pegar sus enlaces.');
      });
    return () => controller.abort();
  }, []);

  const versionParts = versionDraft ?? (nextVersions[profile]?.split('.') ?? ['', '', '']);
  const versionValid = versionParts.every(part => versionPart.test(part));

  function selectProfile(value) {
    setProfile(value);
    setVersionDraft(null);
    setUrl(null);
  }

  const suggestedServer = releases.find(release => release.profile === profile && release.serverAddress)?.serverAddress
    ?? releases.find(release => release.serverAddress)?.serverAddress;

  const suggestedBackground = releases.find(release => release.profile === profile && release.backgroundUrl)?.backgroundUrl
    ?? releases.find(release => release.backgroundUrl)?.backgroundUrl;

  const selectedZip = url ?? assets[profile] ?? '';
  const selectedBackground = backgroundUrl ?? assets.background ?? '';
  const disabled = busy || Boolean(uploading);

  async function uploadArchive(file, kind) {
    if (!profile || disabled) return;
    const isForge = kind === 'forge';
    const label = isForge ? 'Forge' : 'ZIP';
    setError('');
    setUploading('Preparando subida de ' + label + '…');
    try {
      const extension = isForge ? /\.jar$/i : /\.zip$/i;
      const header = new DataView(await file.slice(0, 4).arrayBuffer());
      const signature = header.byteLength === 4 ? header.getUint32(0) : 0;
      const validArchive = signature === 0x504b0304 || (!isForge && signature === 0x504b0506);
      if (!extension.test(file.name) || file.size < 22 || !validArchive) {
        setError(isForge ? 'Selecciona un instalador de Forge en formato JAR.' : 'Selecciona un ZIP válido.');
        return;
      }
      const route = endpoint + '/assets/' + (isForge ? 'forge' : profile + '/zip');
      const { data } = await api.post(route, { size: file.size, name: file.name });
      setUploading('Subiendo ' + label + '…');
      await axios.put(data.uploadUrl, file, {
        headers: { 'Content-Type': data.contentType, 'If-None-Match': '*' },
        onUploadProgress: ({ loaded }) => {
          const percent = Math.min(100, Math.floor(loaded / file.size * 100));
          setUploading(percent === 100 ? 'Esperando confirmación de R2…' : 'Subiendo ' + label + '… ' + percent + '%');
        },
      });
      if (isForge) {
        setForgeUrl(data.url);
      } else {
        setAssets(current => ({ ...current, [profile]: data.url }));
        setUrl(data.url);
      }
    } catch (err) {
      setError(err.response?.data?.message ||
        'No se pudo completar la subida de ' + label + ' a R2. Puedes reintentar o pegar su enlace público.');
    } finally {
      setUploading('');
    }
  }

  async function uploadBackground(file) {
    if (!profile || disabled) return;
    if (!file.size || file.size > 8 * 1024 ** 2) {
      setError('Selecciona un fondo de hasta 8 MiB.');
      return;
    }
    setError('');
    setUploading('Subiendo fondo…');
    const body = new FormData();
    body.append('file', file);
    try {
      const { data } = await api.post(endpoint + '/assets/background', body, {
        headers: { 'Content-Type': undefined },
        timeout: 300_000,
      });
      setAssets(current => ({ ...current, background: data.url }));
      setBackgroundUrl(data.url);
    } catch (err) {
      setError(err.response?.data?.message || 'No se pudo subir el fondo.');
    } finally {
      setUploading('');
    }
  }

  async function save(event) {
    event.preventDefault();
    if (!profile || !versionValid || !selectedZip || disabled) return;
    setBusy(true);
    setError('');
    try {
      const { data } = await api.post(endpoint, {
        profile, version: versionParts.join('.'), url: selectedZip.trim(), forgeUrl: forgeUrl.trim(),
        serverAddress: serverAddress.trim(), backgroundUrl: selectedBackground.trim(), published,
      });
      setReleases(current => [data.release, ...current]);
      setNextVersions(current => ({ ...current, [profile]: data.nextVersion }));
      setVersionDraft(null);
      setUrl(null);
      setForgeUrl('');
      setServerAddress('');
      setBackgroundUrl(null);
      setPublished(false);
    } catch (err) {
      setError(err.response?.data?.message || 'No se pudo guardar la versión.');
    } finally {
      setBusy(false);
    }
  }

  async function toggle(release) {
    setBusy(true);
    setError('');
    try {
      const { data } = await api.patch(`${endpoint}/${release.id}`, { published: !release.published });
      setReleases(current => current.map(item => item.id === data.id ? { ...item, published: data.published } : item));
    } catch (err) {
      setError(err.response?.data?.message || 'No se pudo cambiar la publicación.');
    } finally {
      setBusy(false);
    }
  }

  async function remove(release) {
    setPendingDelete(null);
    setBusy(true);
    setError('');
    try {
      await api.delete(`${endpoint}/${release.id}`);
      setReleases(current => current.filter(item => item.id !== release.id));
      try {
        const { data } = await api.get(endpoint);
        setNextVersions(data.nextVersions);
      } catch {
        setError('Se eliminó la versión. Recarga para consultar la próxima sugerencia.');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'No se pudo eliminar la versión.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-6 text-[var(--ins-text-white)]">
      <div>
        <h2 className="text-xl font-bold">Versiones del juego</h2>
        <p className="mt-1 text-sm text-[var(--ins-text-gray)]">Publica un modpack para el perfil que elijas.</p>
      </div>

      <form onSubmit={save} className="@container">
        <div className="grid gap-x-4 gap-y-3 @lg:grid-cols-2 @3xl:grid-cols-3">
          <label className="block text-sm font-semibold">
            Perfil de instalación
            <select
              className="mt-2 block w-full rounded-xl border border-white/15 bg-black/20 px-3 py-2 [color-scheme:dark]"
              value={profile} onChange={event => selectProfile(event.target.value)} required disabled={disabled}
            >
              <option value="">Selecciona un perfil</option>
              {profiles.map(item => <option key={item} value={item}>{profileLabels[item] ?? item}</option>)}
            </select>
          </label>
          <fieldset className="min-w-0">
            <legend className="text-sm font-semibold">Número de versión</legend>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {versionLabels.map((label, index) => (
                <label key={label} className="block min-w-0">
                  <input
                    className="block w-full min-w-0 rounded-xl border border-white/15 bg-black/20 px-2 py-2 text-sm text-[var(--ins-text-white)]"
                    type="text" inputMode="numeric" pattern="0|[1-9][0-9]{0,8}"
                    value={versionParts[index]} required maxLength={9} disabled={disabled || !profile}
                    onChange={event => {
                      const value = event.target.value;
                      if (/^[0-9]*$/.test(value)) {
                        setVersionDraft(versionParts.map((part, position) => position === index ? value : part));
                      }
                    }}
                  />
                  <span className="mt-1 block text-xs text-[var(--ins-text-gray)]">{label}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <ReleaseAssetField title="ZIP del modpack" value={selectedZip} onChange={setUrl}
            onUpload={file => uploadArchive(file, 'zip')} accept=".zip" required disabled={disabled || !profile}
            placeholder="https://descargas.dannprod.com/…/modpack.zip">
            {assets.sharedZip && assets.sharedZip !== selectedZip && (
              <button type="button" disabled={disabled || !profile} onClick={() => setUrl(assets.sharedZip)}
                className="rounded-lg border border-white/15 px-3 py-1.5 text-xs disabled:opacity-50">
                Usar último ZIP compartido
              </button>
            )}
          </ReleaseAssetField>
          <ReleaseAssetField title="Instalador de Forge (opcional)" value={forgeUrl} onChange={setForgeUrl}
            onUpload={file => uploadArchive(file, 'forge')} accept=".jar"
            placeholder={defaultForgeUrl} disabled={disabled || !profile}>
            <span className="text-xs text-[var(--ins-text-gray)]">Déjalo vacío para usar el instalador predeterminado.</span>
          </ReleaseAssetField>
          <label className="block min-w-0 text-sm font-semibold">
            Servidor de Minecraft (opcional)
            <input
              className="mt-2 block w-full rounded-xl border border-white/15 bg-black/20 px-3 py-2"
              type="text" value={serverAddress} onChange={event => setServerAddress(event.target.value)}
              placeholder={suggestedServer ?? 'play.tierradetodos.net:25566'} maxLength={255} disabled={disabled}
              autoCapitalize="none" spellCheck={false}
            />
            {suggestedServer && <span className="mt-1 block text-xs font-normal text-[var(--ins-text-gray)]">Deja el campo vacío para usar {suggestedServer}.</span>}
          </label>
          <ReleaseAssetField title="Fondo del launcher y del juego (opcional)" value={selectedBackground}
            onChange={setBackgroundUrl} onUpload={uploadBackground}
            accept=".png,.jpg,.jpeg" disabled={disabled || !profile}
            placeholder={suggestedBackground ?? 'PNG o JPG, hasta 8 MB'} />
          <div className="flex flex-wrap items-end justify-between gap-3 self-end col-span-full">
            <label className="flex items-center gap-2 py-2 text-sm">
              <input type="checkbox" checked={published} onChange={event => setPublished(event.target.checked)} disabled={disabled} />
              Publicado
            </label>
            <button type="submit" disabled={disabled || !profile || !versionValid || !selectedZip} className="rounded-xl bg-[var(--secondary-color)] px-4 py-2 text-sm font-bold text-black disabled:opacity-50">
              Guardar versión
            </button>
          </div>
        </div>
      </form>

      {uploading && <p role="status" className="text-sm">{uploading}</p>}
      {assetError && <p className="text-sm text-[var(--ins-text-gray)]">{assetError}</p>}
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      {!busy && !error && releases.length === 0 && <p className="text-sm text-[var(--ins-text-gray)]">Todavía no hay versiones.</p>}
      <ul className="divide-y divide-white/10">
        {releases.map(release => (
          <li key={release.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div>
              <p className="font-semibold">{profileLabels[release.profile] ?? release.profile} · {release.version}</p>
              <p className="text-sm text-[var(--ins-text-gray)]">{release.published ? 'Publicada' : 'Borrador'}{release.loaderVersion && ` · Forge ${release.loaderVersion}`}</p>
              {release.serverAddress && <p className="break-all text-sm text-[var(--ins-text-gray)]">{release.serverAddress}</p>}
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => toggle(release)} disabled={disabled} className="rounded-xl border border-white/15 px-3 py-2 text-sm disabled:opacity-50">
                {release.published ? 'Despublicar' : 'Publicar'}
              </button>
              <button type="button" onClick={() => setPendingDelete(release)} disabled={disabled} className="rounded-xl border border-rose-400/30 px-3 py-2 text-sm text-rose-300 disabled:opacity-50">
                Eliminar
              </button>
            </div>
          </li>
        ))}
      </ul>
      <AlertModal
        isOpen={Boolean(pendingDelete)}
        type="warning"
        title="Eliminar versión"
        message={`Se eliminará la versión ${pendingDelete?.version ?? ''} del perfil ${profileLabels[pendingDelete?.profile] ?? ''}. Los archivos seguirán en R2.`}
        confirmText="Eliminar"
        onClose={() => setPendingDelete(null)}
        onConfirm={() => pendingDelete && remove(pendingDelete)}
      />
    </section>
  );
}

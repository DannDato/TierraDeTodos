import { useEffect, useState } from 'react';
import { ChevronDown, Trash2 } from 'lucide-react';
import axios from 'axios';
import api from '../../../api/axios';
import GamePublicationForm from './GamePublicationForm';
import ReleaseAssetField from './ReleaseAssetField';
import AlertModal from '../../../elements/AlertModal';
import GameStorageReset from './GameStorageReset';
import { useAdminAccess } from '../../shared/AdminRoute';

const endpoint = '/admin/game-versions';
const versionLabels = ['Mayor', 'Menor', 'Parche'];
const versionPart = /^(0|[1-9][0-9]{0,8})$/;
const profileLabels = { calidad: 'Calidad', equilibrado: 'Equilibrado', rendimiento: 'Rendimiento',
  calidad_amd: 'Calidad · AMD', calidad_nvidia: 'Calidad · NVIDIA',
};

export default function GameVersionsManagerView() {
  const access = useAdminAccess();
  const [releases, setReleases] = useState([]);
  const [publicationReload, setPublicationReload] = useState(0);
  const [profiles, setProfiles] = useState([]);
  const [nextVersions, setNextVersions] = useState({});
  const [versionDraft, setVersionDraft] = useState(null);
  const [profile, setProfile] = useState('');
  const [url, setUrl] = useState(null);
  const [assets, setAssets] = useState({});
  const [assetError, setAssetError] = useState('');
  const [uploading, setUploading] = useState('');
  const [defaultForgeUrl, setDefaultForgeUrl] = useState('');
  const [pendingDelete, setPendingDelete] = useState(null);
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

  const selectedZip = url ?? assets[profile] ?? '';
  const disabled = busy || Boolean(uploading);

  async function uploadArchive(file) {
    if (!profile || disabled) return;
    const label = 'ZIP';
    setError('');
    setUploading('Preparando subida de ' + label + '…');
    try {
      const extension = /\.zip$/i;
      const header = new DataView(await file.slice(0, 4).arrayBuffer());
      const signature = header.byteLength === 4 ? header.getUint32(0) : 0;
      const validArchive = signature === 0x504b0304 || signature === 0x504b0506;
      if (!extension.test(file.name) || file.size < 22 || !validArchive) {
        setError('Selecciona un ZIP válido.');
        return;
      }
      const route = endpoint + '/assets/' + profile + '/zip';
      const { data } = await api.post(route, { size: file.size, name: file.name });
      setUploading('Subiendo ' + label + '…');
      await axios.put(data.uploadUrl, file, {
        headers: { 'Content-Type': data.contentType, 'If-None-Match': '*' },
        onUploadProgress: ({ loaded }) => {
          const percent = Math.min(100, Math.floor(loaded / file.size * 100));
          setUploading(percent === 100 ? 'Esperando confirmación de R2…' : 'Subiendo ' + label + '… ' + percent + '%');
        },
      });
      setAssets(current => ({ ...current, [profile]: data.url }));
      setUrl(data.url);
    } catch (err) {
      if (err.response?.data?.message) {
        setError(err.response.data.message);
      } else if (err.response) {
        setError('R2 rechazó el ZIP (HTTP ' + err.response.status + ').');
      } else if (err.code === 'ERR_NETWORK') {
        setError('El navegador no pudo subir el ZIP. Revisa la conexión y que R2 permita el origen ' + window.location.origin + ' en su política CORS.');
      } else {
        setError('No se pudo preparar la subida del ZIP. Reintenta o pega su enlace público.');
      }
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
        profile, version: versionParts.join('.'), url: selectedZip.trim(),
      });
      setReleases(current => [data.release, ...current]);
      setNextVersions(current => ({ ...current, [profile]: data.nextVersion }));
      setVersionDraft(null);
      setUrl(null);
    } catch (err) {
      setError(err.response?.data?.message || 'No se pudo guardar la versión.');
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
        <h2 className="text-xl font-bold">Publicación</h2>
        <p className="mt-1 text-sm text-[var(--ins-text-gray)]">{releases.length ? 'Publica el manifiesto común y gestiona los ZIP visuales.' : 'Crea un perfil visual para habilitar la publicación.'}</p>
      </div>

      <GamePublicationForm key={publicationReload} releases={releases} disabled={disabled} latestBackground={assets.background} defaultForgeUrl={defaultForgeUrl} />

      {profiles.length > 0 && (
      <details open={releases.length === 0} className="group rounded-xl border border-white/10">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-semibold hover:bg-white/5 [&::-webkit-details-marker]:hidden">
          Crear versión visual por perfil
          <ChevronDown size={16} aria-hidden="true" className="shrink-0 transition-transform group-open:rotate-180" />
        </summary>
        <form onSubmit={save} className="@container px-4 pb-4">
          <div className="grid gap-x-4 gap-y-3 @lg:grid-cols-2 @3xl:grid-cols-3">
            <label className="block text-sm font-semibold">
              Perfil de instalación
              <select
                className="mt-2 block min-h-11 w-full rounded-xl border border-white/15 bg-black/20 px-3 py-2 text-[var(--ins-text-white)] [color-scheme:dark] outline-none focus:border-[var(--secondary-color)]"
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
                      className="block min-h-11 w-full min-w-0 rounded-xl border border-white/15 bg-black/20 px-2 py-2 text-sm text-[var(--ins-text-white)]"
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
            <ReleaseAssetField title="ZIP visual" value={selectedZip} onChange={setUrl}
              onUpload={uploadArchive} accept=".zip" required disabled={disabled || !profile}
              placeholder="https://descargas.dannprod.com/…/modpack.zip">
              {assets.sharedZip && assets.sharedZip !== selectedZip && (
                <button type="button" disabled={disabled || !profile} onClick={() => setUrl(assets.sharedZip)}
                  className="rounded-lg border border-white/15 px-3 py-1.5 text-xs disabled:opacity-50">
                  Usar último ZIP compartido
                </button>
              )}
            </ReleaseAssetField>
            <div className="col-span-full flex justify-end">
              <button type="submit" disabled={disabled || !profile || !versionValid || !selectedZip} className="rounded-xl bg-[var(--secondary-color)] px-4 py-2 text-sm font-bold text-[var(--ins-text-white)] disabled:opacity-50">
                Guardar versión visual
              </button>
            </div>
          </div>
        </form>
      </details>
      )}

      {uploading && <p role="status" className="text-sm">{uploading}</p>}
      {assetError && <p className="text-sm text-[var(--ins-text-gray)]">{assetError}</p>}
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      {releases.length > 0 && <h3 className="font-semibold">Versiones visuales</h3>}
      <ul className="divide-y divide-white/10">
        {releases.map(release => (
          <li key={release.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div>
              <p className="font-semibold">{profileLabels[release.profile] ?? release.profile} · {release.version}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setPendingDelete(release)} disabled={disabled} className="rounded-xl border border-rose-400/30 p-2 text-rose-300 hover:bg-rose-400/10 disabled:opacity-50" title="Eliminar versión" aria-label="Eliminar versión">
                <Trash2 size={16} />
              </button>
            </div>
          </li>
        ))}
      </ul>
      {access?.canResetStorage && <GameStorageReset disabled={disabled} onReset={() => {
        setPublicationReload(value => value + 1); setReleases([]); setAssets({}); setProfile(''); setVersionDraft(null); setUrl(null);
        api.get(endpoint).then(({ data }) => { setNextVersions(data.nextVersions); setProfiles(data.profiles); }).catch(() => {});
      }} />}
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

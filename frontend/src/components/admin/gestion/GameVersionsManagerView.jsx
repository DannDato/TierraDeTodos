import { useEffect, useState } from 'react';
import api from '../../../api/axios';
import AlertModal from '../../../elements/AlertModal';

const endpoint = '/admin/game-versions';
const versionLabels = ['Mayor', 'Menor', 'Parche'];
const versionPart = /^(0|[1-9][0-9]{0,8})$/;
const profileLabels = { calidad: 'Calidad', equilibrado: 'Equilibrado', rendimiento: 'Rendimiento' };

export default function GameVersionsManagerView() {
  const [releases, setReleases] = useState([]);
  const [profiles, setProfiles] = useState([]);
  const [nextVersions, setNextVersions] = useState({});
  const [versionDraft, setVersionDraft] = useState(null);
  const [profile, setProfile] = useState('');
  const [url, setUrl] = useState('');
  const [backgroundUrl, setBackgroundUrl] = useState('');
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
    return () => controller.abort();
  }, []);

  const versionParts = versionDraft ?? (nextVersions[profile]?.split('.') ?? ['', '', '']);
  const versionValid = versionParts.every(part => versionPart.test(part));

  function selectProfile(value) {
    setProfile(value);
    setVersionDraft(null);
  }

  const suggestedServer = releases.find(release => release.profile === profile && release.serverAddress)?.serverAddress
    ?? releases.find(release => release.serverAddress)?.serverAddress;

  const suggestedBackground = releases.find(release => release.profile === profile && release.backgroundUrl)?.backgroundUrl
    ?? releases.find(release => release.backgroundUrl)?.backgroundUrl;

  async function save(event) {
    event.preventDefault();
    if (!profile || !versionValid || busy) return;
    setBusy(true);
    setError('');
    try {
      const { data } = await api.post(endpoint, {
        profile, version: versionParts.join('.'), url: url.trim(), forgeUrl: forgeUrl.trim(),
        serverAddress: serverAddress.trim(), backgroundUrl: backgroundUrl.trim(), published,
      });
      setReleases(current => [data.release, ...current]);
      setNextVersions(current => ({ ...current, [profile]: data.nextVersion }));
      setVersionDraft(null);
      setUrl('');
      setForgeUrl('');
      setServerAddress('');
      setBackgroundUrl('');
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
              value={profile} onChange={event => selectProfile(event.target.value)} required disabled={busy}
            >
              <option value="">Selecciona un perfil</option>
              {profiles.map(item => <option key={item} value={item}>{profileLabels[item] ?? item}</option>)}
            </select>
          </label>
          <fieldset className="min-w-0">
            <legend className="text-sm font-semibold">Número de versión</legend>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {versionLabels.map((label, index) => (
                <label key={label} className="min-w-0 text-xs text-[var(--ins-text-gray)]">
                  {label}
                  <input
                    className="mt-1 block w-full min-w-0 rounded-xl border border-white/15 bg-black/20 px-2 py-2 text-sm text-[var(--ins-text-white)]"
                    type="text" inputMode="numeric" pattern="0|[1-9][0-9]{0,8}"
                    value={versionParts[index]} required maxLength={9} disabled={busy || !profile}
                    onChange={event => {
                      const value = event.target.value;
                      if (/^[0-9]*$/.test(value)) {
                        setVersionDraft(versionParts.map((part, position) => position === index ? value : part));
                      }
                    }}
                  />
                </label>
              ))}
            </div>
          </fieldset>
          <label className="block min-w-0 text-sm font-semibold">
            URL pública del ZIP
            <input
              className="mt-2 block w-full rounded-xl border border-white/15 bg-black/20 px-3 py-2"
              type="url" value={url} onChange={event => setUrl(event.target.value)}
              placeholder="https://descargas.dannprod.com/…/modpack.zip"
              required maxLength={2048} disabled={busy}
            />
          </label>
          <label className="block min-w-0 text-sm font-semibold">
            URL del instalador de Forge (opcional)
            <input
              className="mt-2 block w-full rounded-xl border border-white/15 bg-black/20 px-3 py-2"
              type="url" value={forgeUrl} onChange={event => setForgeUrl(event.target.value)}
              placeholder={defaultForgeUrl} maxLength={2048} disabled={busy}
            />
            <span className="mt-1 block text-xs font-normal text-[var(--ins-text-gray)]">Déjala vacía para usar el instalador predeterminado.</span>
          </label>
          <label className="block min-w-0 text-sm font-semibold">
            Servidor de Minecraft (opcional)
            <input
              className="mt-2 block w-full rounded-xl border border-white/15 bg-black/20 px-3 py-2"
              type="text" value={serverAddress} onChange={event => setServerAddress(event.target.value)}
              placeholder={suggestedServer ?? 'play.tierradetodos.net:25566'} maxLength={255} disabled={busy}
              autoCapitalize="none" spellCheck={false}
            />
            {suggestedServer && <span className="mt-1 block text-xs font-normal text-[var(--ins-text-gray)]">Deja el campo vacío para usar {suggestedServer}.</span>}
          </label>
          <label className="block min-w-0 text-sm font-semibold">
            Fondo del launcher y del juego (opcional)
            <input
              className="mt-2 block w-full rounded-xl border border-white/15 bg-black/20 px-3 py-2"
              type="url" value={backgroundUrl} onChange={event => setBackgroundUrl(event.target.value)}
              placeholder={suggestedBackground ?? 'https://descargas.dannprod.com/…/fondo.png'} maxLength={2048} disabled={busy}
            />
            <span className="mt-1 block text-xs font-normal text-[var(--ins-text-gray)]">
              {suggestedBackground ? 'Deja vacío para reutilizar el último fondo.' : 'URL pública de R2. PNG o JPG, hasta 8 MB.'}
            </span>
          </label>
          <div className="flex flex-wrap items-end justify-between gap-3 self-end col-span-full">
            <label className="flex items-center gap-2 py-2 text-sm">
              <input type="checkbox" checked={published} onChange={event => setPublished(event.target.checked)} disabled={busy} />
              Publicado
            </label>
            <button type="submit" disabled={busy || !profile || !versionValid} className="rounded-xl bg-[var(--secondary-color)] px-4 py-2 text-sm font-bold text-black disabled:opacity-50">
              Guardar versión
            </button>
          </div>
        </div>
      </form>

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
              <button type="button" onClick={() => toggle(release)} disabled={busy} className="rounded-xl border border-white/15 px-3 py-2 text-sm disabled:opacity-50">
                {release.published ? 'Despublicar' : 'Publicar'}
              </button>
              <button type="button" onClick={() => setPendingDelete(release)} disabled={busy} className="rounded-xl border border-rose-400/30 px-3 py-2 text-sm text-rose-300 disabled:opacity-50">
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

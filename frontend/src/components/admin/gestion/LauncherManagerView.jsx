import { useEffect, useState } from "react";
import axios from "axios";
import { Download, Trash2 } from "lucide-react";
import api from "../../../api/axios";
import Button from "../../../elements/Button";
import ReleaseAssetField from "./ReleaseAssetField";
import AlertModal from "../../../elements/AlertModal";

const endpoint = "/admin/launcher/releases";

export default function LauncherManagerView() {
  const [release, setRelease] = useState(null);
  const [history, setHistory] = useState([]);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [file, setFile] = useState(null);
  const [uploaded, setUploaded] = useState(null);
  const [working, setWorking] = useState(true);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [published, setPublished] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    api.get(endpoint, { signal: controller.signal })
      .then(({ data }) => { setHistory(data.releases); setRelease(data.releases[0] ?? null); })
      .catch(() => {
        if (!controller.signal.aborted) setError("No se pudo consultar la publicación actual.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setWorking(false);
      });
    return () => controller.abort();
  }, []);

  async function publish(event) {
    event.preventDefault();
    if (!file || working) return;
    const form = event.currentTarget;
    setWorking(true);
    setError("");
    setPublished(false);
    try {
      let candidate = uploaded;
      if (!candidate) {
        setProgress("Preparando subida…");
        const { data } = await api.post(endpoint + "/upload", { name: file.name, size: file.size });
        setProgress("Subiendo a R2…");
        await axios.put(data.uploadUrl, file, {
          headers: { "Content-Type": data.contentType, "If-None-Match": "*" },
          onUploadProgress: ({ loaded }) => {
            const percent = Math.min(100, Math.floor(loaded * 100 / file.size));
            setProgress(percent === 100 ? "Esperando confirmación de R2…" : "Subiendo a R2… " + percent + "%");
          },
        });
        candidate = { url: data.url, size: file.size };
        setUploaded(candidate);
      }
      setProgress("Verificando y publicando…");
      const response = await api.post(endpoint, candidate);
      setRelease(response.data.release);
      setHistory(current => [response.data.release, ...current.filter(item => item.version !== response.data.release.version)]);
      setPublished(true);
      setFile(null);
      setUploaded(null);
      form.reset();
    } catch (err) {
      const details = err.response?.data;
      if (["missing_installer", "invalid_installer"].includes(details?.code)) setUploaded(null);
      setError(details?.message || "No se pudo publicar el instalador. Revisa la conexión y vuelve a intentar.");
    } finally {
      setWorking(false);
      setProgress("");
    }
  }

  async function removeRelease() {
    if (!pendingDelete || working) return;
    const id = pendingDelete.id;
    setPendingDelete(null);
    setWorking(true);
    setError("");
    try {
      await api.delete(endpoint + "/" + id);
      setHistory(current => current.filter(item => item.id !== id));
    } catch (failure) {
      setError(failure.response?.data?.message || "No se pudo eliminar el instalador.");
    } finally { setWorking(false); }
  }
  return (
    <section className="space-y-6 text-[var(--ins-text-white)]">
      <div>
        <h2 className="text-xl font-bold">Launcher</h2>
        <p className="mt-1 text-sm text-[var(--ins-text-gray)]">
          Publica el instalador de Windows que se descarga desde Inicio.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-y border-current/10 py-4">
        <div>
          <p className="text-xs font-medium text-[var(--ins-text-gray)]">Versión disponible</p>
          <p className="mt-1 font-semibold">
            {release ? "TDT " + release.version : working && !progress ? "Consultando…" : "Sin instalador disponible"}
          </p>
          {release && <p className="text-xs text-[var(--ins-text-gray)]">
            {new Intl.NumberFormat("es-MX", { maximumFractionDigits: 1 }).format(release.sizeBytes / 1024 ** 2)} MiB
          </p>}
        </div>
        {release && <Button href={release.url} variant="secondary" size="sm"><Download size={16} /> Descargar</Button>}
      </div>

      <form onSubmit={publish} className="space-y-3">
        <div className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
          <ReleaseAssetField title="Instalador de Windows" value={file?.name} accept=".exe" disabled={working}
            placeholder="Seleccionar instalador .exe" onUpload={selected => {
              setFile(selected); setUploaded(null); setPublished(false); setError("");
            }} />
          <Button type="submit" size="sm" disabled={working || !file} className="min-h-11 text-[var(--ins-text-white)] disabled:opacity-50 disabled:hover:scale-100">
            {uploaded ? "Reintentar publicación" : "Publicar instalador"}
          </Button>
        </div>
        <p className="text-xs text-[var(--ins-text-gray)]">Usa el archivo TDT-Setup-X.Y.Z.exe generado por electron-builder.</p>
      </form>

      <div aria-live="polite" className="text-sm">
        {progress || (published && "Instalador publicado. Ya está disponible en Inicio.")}
      </div>
      {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
      {history.length > 0 && (
        <section>
          <h3 className="mb-2 font-semibold">Historial de instaladores</h3>
          <ul className="divide-y divide-white/10">
            {history.map(item => (
              <li key={item.id} className="flex items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-semibold">TDT {item.version}</p>
                  <p className="text-xs text-[var(--ins-text-gray)]">{new Date(item.publishedAt).toLocaleString("es-MX")}</p>
                </div>
                {item.version === release?.version ? <span className="text-xs text-emerald-300">Vigente</span> : (
                  <div className="flex items-center gap-2">
                    <a href={item.url} className="rounded-xl border border-white/15 p-2 text-[var(--ins-text-white)] hover:bg-white/5" aria-label={"Descargar " + item.version}><Download size={16} /></a>
                    <button type="button" disabled={working} onClick={() => setPendingDelete(item)}
                      className="rounded-xl border border-rose-400/30 p-2 text-rose-300 hover:bg-rose-400/10 disabled:opacity-50"
                      aria-label={"Eliminar " + item.version} title="Eliminar instalador"><Trash2 size={16} /></button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      <AlertModal isOpen={Boolean(pendingDelete)} type="warning" title="Eliminar instalador anterior"
        message={"El instalador TDT " + (pendingDelete?.version ?? "") + " se eliminará de R2 y del historial."}
        confirmText="Eliminar" onClose={() => setPendingDelete(null)} onConfirm={removeRelease} />
    </section>
  );
}

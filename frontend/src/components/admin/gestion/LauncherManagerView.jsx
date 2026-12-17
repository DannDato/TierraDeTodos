import { useEffect, useState } from "react";
import axios from "axios";
import { Download, Upload } from "lucide-react";
import api from "../../../api/axios";
import Button from "../../../elements/Button";

const endpoint = "/admin/launcher/releases";

export default function LauncherManagerView() {
  const [release, setRelease] = useState(null);
  const [file, setFile] = useState(null);
  const [uploaded, setUploaded] = useState(null);
  const [working, setWorking] = useState(true);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [published, setPublished] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    api.get("/launcher/releases/latest", { signal: controller.signal })
      .then(({ data }) => setRelease(data.release))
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

  return (
    <div className="box-main p-5 md:p-6 space-y-5">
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
        <label className="block text-sm font-semibold" htmlFor="launcher-installer">Instalador de Windows</label>
        <div className="flex flex-wrap items-center gap-3">
          <input
            id="launcher-installer"
            type="file"
            accept=".exe"
            disabled={working}
            onChange={(event) => { setFile(event.target.files[0] ?? null); setUploaded(null); setPublished(false); setError(""); }}
            className="max-w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:px-3 file:py-2 file:font-semibold"
          />
          <Button type="submit" size="sm" disabled={working || !file} className="disabled:opacity-50 disabled:hover:scale-100">
            <Upload size={16} /> {uploaded ? "Reintentar publicación" : "Publicar instalador"}
          </Button>
        </div>
        <p className="text-xs text-[var(--ins-text-gray)]">Usa el archivo TDT-Setup-X.Y.Z.exe generado por electron-builder.</p>
      </form>

      <div aria-live="polite" className="text-sm">
        {progress || (published && "Instalador publicado. Ya está disponible en Inicio.")}
      </div>
      {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
    </div>
  );
}

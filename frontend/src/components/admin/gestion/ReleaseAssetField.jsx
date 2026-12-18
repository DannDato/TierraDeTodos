import { useRef, useState } from 'react';
import { FileUp, Link2 } from 'lucide-react';

export default function ReleaseAssetField({ title, value, onChange, onUpload, accept, placeholder, disabled, required, children }) {
  const input = useRef(null);
  const [editingUrl, setEditingUrl] = useState(false);
  let display = value;
  if (onChange && value) {
    try {
      display = decodeURIComponent(new URL(value).pathname.split('/').at(-1));
    } catch {
      display = value;
    }
  }

  return (
    <div className="min-w-0 text-sm">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="font-semibold text-[var(--ins-text-white)]">{title}</span>
        {onChange && (
          <button type="button" disabled={disabled} onClick={() => setEditingUrl(current => !current)}
            className="inline-flex shrink-0 items-center gap-1 text-xs text-[var(--ins-text-gray)] hover:text-[var(--ins-text-white)] disabled:opacity-50"
            aria-label={editingUrl ? 'Seleccionar archivo' : 'Pegar enlace'} aria-expanded={editingUrl}>
            <Link2 size={14} />{editingUrl ? 'Archivo' : 'URL'}
          </button>
        )}
      </div>
      {editingUrl && onChange ? (
        <input className="block min-h-11 w-full rounded-xl border border-white/15 bg-black/20 px-3 py-2 text-[var(--ins-text-white)] outline-none focus:border-[var(--secondary-color)]"
          type="url" value={value ?? ''} placeholder="https://…" onChange={event => onChange(event.target.value)}
          maxLength={2048} disabled={disabled} required={required} aria-label={title + ' URL'} />
      ) : (
        <button type="button" disabled={disabled} onClick={() => input.current?.click()}
          className="flex min-h-11 w-full items-center gap-2 rounded-xl border border-white/15 bg-black/20 px-3 py-2 text-left outline-none transition hover:border-[var(--secondary-color)] focus-visible:border-[var(--secondary-color)] disabled:cursor-not-allowed disabled:opacity-50"
          title={value || placeholder} aria-label={'Seleccionar ' + title}>
          <FileUp size={17} className="shrink-0 text-[var(--ins-text-gray)]" />
          <span className={'min-w-0 flex-1 truncate ' + (value ? 'text-[var(--ins-text-white)]' : 'text-[var(--ins-text-gray)]')}>
            {display || placeholder || 'Seleccionar archivo'}
          </span>
        </button>
      )}
      <input ref={input} className="hidden" type="file" accept={accept} disabled={disabled}
        onChange={event => {
          const file = event.target.files[0];
          event.target.value = '';
          if (file) { setEditingUrl(false); onUpload(file); }
        }} />
      {children && <div className="mt-2 flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

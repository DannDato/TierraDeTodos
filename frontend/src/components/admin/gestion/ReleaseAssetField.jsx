export default function ReleaseAssetField({ title, value, onChange, onUpload, accept, placeholder, disabled, required, children }) {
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

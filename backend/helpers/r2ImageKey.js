export function getOwnedR2ImageKey(url, { folder, ownerId, stem }) {
  if (typeof url !== 'string' || !Number.isSafeInteger(Number(ownerId)) || Number(ownerId) < 1) return null;
  const bases = [process.env.R2_PUBLIC_URL, process.env.R2_ENDPOINT && process.env.R2_BUCKET
    ? `${process.env.R2_ENDPOINT.replace(/\/+$/, '')}/${process.env.R2_BUCKET}` : null];
  const namespace = `${process.env.R2_FOLDER || 'tdt3'}/${folder}/${Number(ownerId)}/${stem}_`;
  for (const base of bases.filter(Boolean)) {
    const path = base.replace(/\/+$/, '') + '/';
    if (!url.startsWith(path + namespace)) continue;
    const filename = url.slice(path.length + namespace.length);
    if (/^(?:\d+|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\.(?:png|webp|jpe?g|gif)$/i.test(filename)) {
      return namespace + filename;
    }
  }
  return null;
}

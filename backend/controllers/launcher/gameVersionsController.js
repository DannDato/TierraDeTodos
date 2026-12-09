import { models } from '../../models/index.js';
import { gameProfiles } from '../../models/gameVersions.model.js';

export function getR2PublicUrl(key) {
  if (!key) return null;
  const base = process.env.R2_PUBLIC_URL;
  if (!base || !URL.canParse(base)) return null;

  const url = new URL(base);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) return null;

  const parts = key.split('/');
  if (parts.some(part => !part || part === '.' || part === '..')) return null;
  url.pathname = url.pathname.replace(/\/+$/, '') + '/' + parts.map(encodeURIComponent).join('/');
  return url.href;
}

export async function getGameVersion(req, res) {
  const { profile } = req.params;
  res.set('Cache-Control', 'private, no-store');

  if (!gameProfiles.includes(profile)) {
    return res.status(400).json({ message: 'Perfil inválido. Usa calidad, equilibrado o rendimiento.' });
  }

  const release = await models.GameVersions.findOne({
    where: { profile, published: true },
    order: [['published_at', 'DESC'], ['id', 'DESC']],
  });

  if (!release) return res.status(404).json({ message: 'No hay una versión publicada para este perfil.' });

  return res.json({
    profile: release.profile,
    version: release.version,
    manifestId: release.manifest_id,
    publishedAt: release.published_at,
    serverAddress: release.server_address ?? null,
    backgroundUrl: getR2PublicUrl(release.background_object_key),
    game: {
      version: release.game_version,
      url: release.game_url,
      sizeBytes: Number(release.game_size_bytes),
      javaMajor: release.java_major,
      loader: release.loader ? { name: release.loader, version: release.loader_version } : null,
    },
    modpack: {
      objectKey: release.modpack_object_key,
      url: getR2PublicUrl(release.modpack_object_key),
      sizeBytes: Number(release.modpack_size_bytes),
    },
  });
}

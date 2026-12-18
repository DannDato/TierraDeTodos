import { officialModDownload } from '../../utils/officialModDownload.js';
import { models } from '../../models/index.js';
import { gameProfiles, gameVisualProfiles, graphicsVariants } from '../../models/gameVersions.model.js';

export function getR2PublicUrl(key) {
  if (typeof key !== 'string' || !key) return null;
  const base = process.env.R2_PUBLIC_URL;
  if (!base || !URL.canParse(base)) return null;

  const url = new URL(base);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) return null;

  const parts = key.split('/');
  if (parts.some(part => !part || part === '.' || part === '..')) return null;
  url.pathname = url.pathname.replace(/\/+$/, '') + '/' + parts.map(encodeURIComponent).join('/');
  return url.href;
}

function readJsonField(value) {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

export async function latestGamePublication(transaction) {
  const item = await models.GamePublications.findOne({
    order: [['createdAt', 'DESC'], ['id', 'DESC']],
    transaction,
  });
  if (!item) return null;

  const { id, version, createdAt } = item;
  return {
    id, version, createdAt,
    profiles: readJsonField(item.profiles),
    common_mods: readJsonField(item.common_mods),
    season: readJsonField(item.season),
    settings: readJsonField(item.settings),
  };
}

export function publicationBackgroundKey(publication) {
  return publication.settings
    ? publication.settings.backgroundObjectKey
    : gameVisualProfiles.map(profile => publication.profiles?.[profile]?.background_object_key).find(Boolean);
}

export async function getPublishedBackground(_req, res) {
  res.set('Cache-Control', 'no-store');
  const publication = await latestGamePublication();
  if (publication) {
    const background = publicationBackgroundKey(publication);
    return res.json({ backgroundUrl: getR2PublicUrl(background) });
  }
  const release = await models.GameVersions.findOne({
    attributes: ['background_object_key'],
    where: { published: true },
    order: [['published_at', 'DESC'], ['id', 'DESC']],
  });
  return res.json({ backgroundUrl: getR2PublicUrl(release?.background_object_key) });
}

export async function getGameVersion(req, res) {
  const { profile } = req.params;
  res.set('Cache-Control', 'private, no-store');

  if (!gameProfiles.includes(profile)) {
    return res.status(400).json({ message: 'Perfil inválido. Usa calidad, equilibrado o rendimiento.' });
  }

  const publication = await latestGamePublication();
  if (publication && req.query.format !== '3' && (req.query.format !== '2' || publication.settings?.fancyMenu)) {
    return res.status(426).json({ message: 'Actualiza el launcher para instalar el manifiesto común.' });
  }
  const gpu = req.query.gpu;
  const variant = profile === 'calidad' && typeof gpu === 'string' && Object.hasOwn(graphicsVariants, gpu)
    ? publication?.profiles?.[graphicsVariants[gpu]]
    : null;
  const release = publication ? variant ?? publication.profiles?.[profile] : await models.GameVersions.findOne({
    where: { profile, published: true },
    order: [['published_at', 'DESC'], ['id', 'DESC']],
  });

  if (!release && publication?.settings?.automaticProfiles) {
    return res.status(404).json({ message: 'No hay una versión publicada para este perfil.' });
  }
  if (publication && (!release?.manifest_id || !getR2PublicUrl(release.modpack_object_key))) {
    return res.status(409).json({ message: 'La publicación activa no tiene un ZIP visual válido para este perfil.' });
  }

  if (!release) return res.status(404).json({ message: 'No hay una versión publicada para este perfil.' });

  const commonMods = publication?.common_mods;
  const seasonalMods = publication?.season?.mods ?? [];
  const validMod = mod => mod?.id && typeof mod.fileName === 'string' && Number.isSafeInteger(mod.sizeBytes) &&
    mod.sizeBytes > 0 && (mod.sourceUrl ? officialModDownload(mod.sourceUrl) : getR2PublicUrl(mod.objectKey));
  if (publication && (!publication.id || !Array.isArray(commonMods) || !Array.isArray(seasonalMods) ||
      !commonMods.every(validMod) || !seasonalMods.every(validMod))) {
    return res.status(409).json({ message: 'La publicación activa tiene datos de mods incompletos. Publica una revisión nueva desde Gestión.' });
  }

  const game = publication?.settings?.forge ?? release;
  return res.json({
    profile,
    graphicsVariant: variant ? gpu : null,
    version: publication?.version ?? release.version,
    manifestId: publication?.id ?? release.manifest_id,
    publishedAt: publication?.createdAt ?? release.published_at,
    ...(publication ? {
      commonMods: [...commonMods, ...seasonalMods].map(mod => ({
        id: mod.id, fileName: mod.fileName, sizeBytes: mod.sizeBytes,
        url: mod.sourceUrl ? officialModDownload(mod.sourceUrl) : getR2PublicUrl(mod.objectKey),
      })),
      visualId: release.manifest_id,
    } : {}),
    serverAddress: publication?.settings?.automaticProfiles
      ? publication.settings.serverAddress ?? null
      : publication?.settings?.serverAddress ?? release.server_address ?? null,
    fancyMenu: publication?.settings?.fancyMenu?.enabled === true ? {
      enabled: true,
      config: {
        objectKey: publication.settings.fancyMenu.objectKey,
        sizeBytes: publication.settings.fancyMenu.sizeBytes,
        url: getR2PublicUrl(publication.settings.fancyMenu.objectKey),
      },
    } : { enabled: false },
    backgroundUrl: getR2PublicUrl(publication?.settings ? publicationBackgroundKey(publication) : release.background_object_key),
    game: {
      version: game.game_version,
      url: game.game_url,
      sizeBytes: Number(game.game_size_bytes),
      javaMajor: game.java_major,
      loader: game.loader ? { name: game.loader, version: game.loader_version } : null,
    },
    modpack: {
      objectKey: release.modpack_object_key,
      url: getR2PublicUrl(release.modpack_object_key),
      sizeBytes: Number(release.modpack_size_bytes),
    },
  });
}

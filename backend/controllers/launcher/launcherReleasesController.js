import { models } from '../../models/index.js';
import { getR2PublicUrl } from './gameVersionsController.js';

export function launcherReleaseResponse(release) {
  return {
    version: release.version,
    sizeBytes: Number(release.sizeBytes),
    publishedAt: release.createdAt,
    url: getR2PublicUrl(release.objectKey),
  };
}

export async function latestLauncherRelease(_req, res, next) {
  res.set('Cache-Control', 'no-store');
  try {
    const release = await models.LauncherVersions.findOne({ order: [['id', 'DESC']] });
    if (!release) return res.json({ release: null });
    const data = launcherReleaseResponse(release);
    if (!data.url) return res.status(503).json({ message: 'La descarga de TDT no está disponible.' });
    return res.json({ release: data });
  } catch (error) {
    return next(error);
  }
}

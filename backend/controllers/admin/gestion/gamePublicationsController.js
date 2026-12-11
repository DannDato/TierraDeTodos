import { Op, UniqueConstraintError } from 'sequelize';
import { db, models } from '../../../models/index.js';
import { officialModDownload } from '../../../utils/officialModDownload.js';
import { gameProfiles } from '../../../models/gameVersions.model.js';
import { getR2PublicUrl, latestGamePublication, publicationBackgroundKey } from '../../launcher/gameVersionsController.js';
import { backgroundUploadLimit, getObjectKey, getObjectSize, getForge, resolveForgeUrl } from './gameVersionsController.js';
import { normalizeMinecraftServerAddress } from '../../../utils/minecraftServerAddress.js';

const versionPattern = /^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/;
const unsafeFilename = /[<>:"/\\|?*\x00-\x1f\x7f]|^(?:CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])\./i;

function summarizePublication(item) {
  return {
    id: item.id,
    version: item.version,
    profileIds: Object.fromEntries(gameProfiles.map(profile => [profile, item.profiles[profile].id])),
    backgroundUrl: getR2PublicUrl(publicationBackgroundKey(item)),
    forgeUrl: item.settings?.forge?.game_url ?? null,
    serverAddress: item.settings?.serverAddress ?? null,
  };
}

export async function listGamePublication(_req, res) {
  res.set('Cache-Control', 'private, no-store');
  const item = await latestGamePublication();
  return res.json({ publication: item ? summarizePublication(item) : null });
}

export async function publishGameManifest(req, res) {
  const { version, profileIds, backgroundUrl, forgeUrl, serverAddress } = req.body ?? {};
  if (typeof version !== 'string' || !versionPattern.test(version)) {
    return res.status(400).json({ message: 'Indica una versión con tres números, por ejemplo 4.0.0.' });
  }
  if (!profileIds || !gameProfiles.every(profile => Number.isSafeInteger(profileIds[profile]) && profileIds[profile] > 0)) {
    return res.status(400).json({ message: 'Selecciona un ZIP visual para cada perfil.' });
  }
  let backgroundObjectKey;
  if (backgroundUrl !== undefined) {
    if (typeof backgroundUrl !== 'string') return res.status(400).json({ message: 'La URL del fondo debe ser texto.' });
    const url = backgroundUrl.trim();
    backgroundObjectKey = url ? getObjectKey(url, /\.(png|jpe?g)$/i) : null;
    if (url && !backgroundObjectKey) {
      return res.status(400).json({ message: 'Usa una imagen PNG o JPG del R2 de Tierra de Todos.' });
    }
    if (backgroundObjectKey) {
      try {
        if (await getObjectSize(backgroundObjectKey) > backgroundUploadLimit) throw new Error();
      } catch {
        return res.status(422).json({ message: 'Comprueba que la imagen esté en R2 y pese como máximo 8 MiB.' });
      }
    }
  }
  let address;
  if (serverAddress !== undefined) {
    try {
      address = normalizeMinecraftServerAddress(serverAddress);
    } catch (error) {
      return res.status(400).json({ message: error.message });
    }
  }
  let forge;
  if (forgeUrl !== undefined) {
    const installer = resolveForgeUrl(forgeUrl);
    if (!installer) return res.status(400).json({ message: 'Usa un instalador de Forge del R2 de Tierra de Todos o del repositorio oficial.' });
    try {
      forge = await getForge(installer);
    } catch {
      return res.status(422).json({ message: 'No se pudo comprobar el instalador de Forge.' });
    }
  }

  class InvalidPublication extends Error {}

  try {
    const publication = await db.transaction(async transaction => {
      const releases = await models.GameVersions.findAll({
        where: { id: { [Op.in]: gameProfiles.map(profile => profileIds[profile]) } }, transaction, lock: true,
      });
      const profiles = {};
      for (const profile of gameProfiles) {
        const release = releases.find(row => row.profile === profile && row.id === profileIds[profile]);
        if (!release || !getR2PublicUrl(release.modpack_object_key)) {
          throw new InvalidPublication('La versión visual de ' + profile + ' ya no está disponible.');
        }
        profiles[profile] = release.get({ plain: true });
      }

      const mods = await models.GameMods.findAll({
        order: [['id', 'ASC']], limit: 1001, transaction, lock: true,
      });
      if (mods.length > 1000) throw new InvalidPublication('El manifiesto admite hasta 1,000 mods habilitados.');
      const names = new Set();
      const commonMods = mods.map(mod => {
        const filename = mod.file_name;
        const folded = filename.toLowerCase();
        const sizeBytes = Number(mod.size_bytes);
        const download = mod.source_url ? officialModDownload(mod.source_url) : getR2PublicUrl(mod.object_key);
        if (!/\.jar$/i.test(filename) || unsafeFilename.test(filename) || names.has(folded) ||
            !download || !Number.isSafeInteger(sizeBytes) || sizeBytes < 1) {
          throw new InvalidPublication('Revisa los nombres y archivos del catálogo. Cada JAR del manifiesto debe tener un nombre único y válido.');
        }
        names.add(folded);
        return {
          id: mod.id, fileName: filename, sizeBytes,
          ...(mod.source_url ? { sourceUrl: download } : { objectKey: mod.object_key }),
        };
      });
      const previous = await latestGamePublication();
      const inheritedForge = forge ?? previous?.settings?.forge;
      if (inheritedForge && gameProfiles.some(profile => profiles[profile].game_version !== inheritedForge.game_version)) {
        throw new InvalidPublication('El instalador de Forge debe usar la misma versión de Minecraft que los tres perfiles.');
      }
      const settings = {
        backgroundObjectKey: backgroundObjectKey !== undefined ? backgroundObjectKey
          : (previous ? publicationBackgroundKey(previous) : publicationBackgroundKey({ profiles })) ?? null,
        serverAddress: address !== undefined ? address : previous?.settings?.serverAddress ?? null,
        forge: inheritedForge ?? null,
      };
      return models.GamePublications.create({ version, profiles, common_mods: commonMods, settings }, { transaction });
    });
    return res.status(201).json(summarizePublication(publication));
  } catch (error) {
    if (error instanceof InvalidPublication) return res.status(422).json({ message: error.message });
    if (error instanceof UniqueConstraintError) return res.status(409).json({ message: 'Ese número de publicación ya existe.' });
    throw error;
  }
}

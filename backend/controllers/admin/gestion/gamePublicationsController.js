import { UniqueConstraintError } from 'sequelize';
import { db, models } from '../../../models/index.js';
import { officialModDownload } from '../../../utils/officialModDownload.js';
import { gameVisualProfiles } from '../../../models/gameVersions.model.js';
import { getR2PublicUrl, latestGamePublication, publicationBackgroundKey } from '../../launcher/gameVersionsController.js';
import { backgroundUploadLimit, getObjectKey, getObjectSize, getForge, resolveForgeUrl } from './gameVersionsController.js';
import { inspectForgeJar, checkForgeTarget, checkCommonDependencies, ModValidationError, modUploadLimit } from '../../../utils/forgeModMetadata.js';
import { normalizeMinecraftServerAddress } from '../../../utils/minecraftServerAddress.js';

const versionPattern = /^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/;
const unsafeFilename = /[<>:"/\\|?*\x00-\x1f\x7f]|^(?:CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])\./i;

function artifactUrl(mod) {
  return mod.source_url ? officialModDownload(mod.source_url) : getR2PublicUrl(mod.object_key);
}

function storedMetadata(mod) {
  const value = mod.forge_metadata;
  return typeof value === 'string' ? JSON.parse(value) : value;
}

async function loadExistingModMetadata(mod) {
  const url = artifactUrl(mod);
  const limit = Number(mod.size_bytes);
  try {
    if (!url || !Number.isSafeInteger(limit) || limit < 22 || limit > modUploadLimit) throw new Error();
    const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(30_000) });
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      throw new Error();
    }

    const chunks = [];
    let length = 0;
    for await (const chunk of response.body) {
      length += chunk.length;
      if (length > limit) throw new Error();
      chunks.push(chunk);
    }
    if (length !== limit) throw new Error();
    const metadata = await inspectForgeJar(Buffer.concat(chunks, length));
    await models.GameMods.update({ forge_metadata: metadata }, { where: { id: mod.id } });
    return metadata;
  } catch (error) {
    if (error instanceof ModValidationError) throw new ModValidationError(mod.file_name + ': ' + error.message);
    throw new ModValidationError(mod.file_name + ': no se pudo verificar el JAR. Comprueba que siga disponible o deshabilítalo.');
  }
}

function summarizePublication(item) {
  return {
    id: item.id,
    version: item.version,
    profileIds: Object.fromEntries(gameVisualProfiles.map(profile => {
      const id = Number(item.profiles?.[profile]?.id);
      return [profile, Number.isSafeInteger(id) && id > 0 ? id : null];
    })),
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
  const { version, backgroundUrl, forgeUrl, serverAddress } = req.body ?? {};
  if (typeof version !== 'string' || !versionPattern.test(version)) {
    return res.status(400).json({ message: 'Indica una versión con tres números, por ejemplo 4.0.0.' });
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

  const warnings = [];
  try {
    const pendingMods = await models.GameMods.findAll({
      where: { forge_metadata: null }, order: [['id', 'ASC']], limit: 1001,
    });
    if (pendingMods.length > 1000) throw new ModValidationError('El manifiesto admite hasta 1,000 mods habilitados.');
    const checked = new Map();
    for (const mod of pendingMods) checked.set(mod.id, await loadExistingModMetadata(mod));

    const publication = await db.transaction(async transaction => {
      const profiles = {};
      for (const profile of gameVisualProfiles) {
        const release = await models.GameVersions.findOne({
          where: { profile }, order: [['id', 'DESC']], transaction, lock: true,
        });
        if (!release) continue;
        if (!getR2PublicUrl(release.modpack_object_key)) {
          throw new InvalidPublication('El ZIP visual más reciente de ' + profile + ' no es válido.');
        }
        profiles[profile] = release.get({ plain: true });
      }

      const visuals = Object.values(profiles);
      if (!visuals.length) throw new InvalidPublication('Crea al menos un perfil de rendimiento para publicar.');

      const mods = await models.GameMods.findAll({
        order: [['id', 'ASC']], limit: 1001, transaction, lock: true,
      });
      if (mods.length > 1000) throw new InvalidPublication('El manifiesto admite hasta 1,000 mods habilitados.');
      const names = new Set();
      const commonMods = mods.map(mod => {
        const filename = mod.file_name;
        const folded = typeof filename === 'string' ? filename.toLowerCase() : '';
        const sizeBytes = Number(mod.size_bytes);
        const download = artifactUrl(mod);
        if (!folded.endsWith('.jar') || unsafeFilename.test(filename) || names.has(folded) ||
            !download || !Number.isSafeInteger(sizeBytes) || sizeBytes < 1) {
          throw new InvalidPublication('Revisa los nombres y archivos del catálogo. Cada JAR del manifiesto debe tener un nombre único y válido.');
        }
        names.add(folded);
        return {
          id: mod.id, fileName: filename, sizeBytes,
          ...(mod.source_url ? { sourceUrl: download } : { objectKey: mod.object_key }),
        };
      });
      const previous = await latestGamePublication(transaction);
      const first = visuals[0];
      const commonForge = forge ?? previous?.settings?.forge ?? {
        game_version: first.game_version,
        game_url: first.game_url,
        game_size_bytes: first.game_size_bytes,
        java_major: first.java_major,
        loader: first.loader,
        loader_version: first.loader_version,
      };
      if (visuals.some(visual => visual.game_version !== commonForge.game_version)) {
        throw new InvalidPublication('Los perfiles deben usar la misma versión de Minecraft que el instalador de Forge.');
      }
      const target = { minecraft: commonForge.game_version, forge: commonForge.loader_version };
      const validated = mods.map(mod => {
        const label = mod.file_name;
        const metadata = checked.get(mod.id) ?? storedMetadata(mod);
        if (!metadata) throw new ModValidationError(label + ': el catálogo cambió. Vuelve a publicar para revisar el archivo.');
        try {
          warnings.push(...checkForgeTarget(metadata, target).map(warning => label + ': ' + warning));
        } catch (error) {
          if (error instanceof ModValidationError) throw new ModValidationError(label + ': ' + error.message);
          throw error;
        }
        return { label, metadata };
      });
      checkCommonDependencies(validated);
      const settings = {
        automaticProfiles: true,
        backgroundObjectKey: backgroundObjectKey !== undefined ? backgroundObjectKey
          : (previous ? publicationBackgroundKey(previous) : publicationBackgroundKey({ profiles })) ?? null,
        serverAddress: address !== undefined ? address : previous?.settings?.automaticProfiles
          ? previous.settings.serverAddress
          : previous?.settings?.serverAddress ?? visuals.find(visual => visual.server_address)?.server_address ?? null,
        forge: commonForge,
      };
      return models.GamePublications.create({ version, profiles, common_mods: commonMods, settings }, { transaction });
    });
    return res.status(201).json({ ...summarizePublication(publication), warnings });
  } catch (error) {
    if (error instanceof InvalidPublication || error instanceof ModValidationError) return res.status(422).json({ message: error.message });
    if (error instanceof UniqueConstraintError) return res.status(409).json({ message: 'Ese número de publicación ya existe.' });
    throw error;
  }
}

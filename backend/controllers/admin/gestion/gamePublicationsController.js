import yauzl from 'yauzl';
import { UniqueConstraintError } from 'sequelize';
import { db, models } from '../../../models/index.js';
import { officialModDownload } from '../../../utils/officialModDownload.js';
import { gameVisualProfiles } from '../../../models/gameVersions.model.js';
import { getR2PublicUrl, latestGamePublication, publicationBackgroundKey } from '../../launcher/gameVersionsController.js';
import { backgroundUploadLimit, getGameAssetKey, getObjectSize, getForge, resolveForgeUrl } from './gameVersionsController.js';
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

async function inspectMenuZip(key) {
  const sizeBytes = await getObjectSize(key);
  if (sizeBytes < 22 || sizeBytes > 64 * 1024 ** 2) throw new Error('Tamaño inválido.');
  const response = await fetch(getR2PublicUrl(key), { redirect: 'error', signal: AbortSignal.timeout(60_000) });
  if (!response.ok || !response.body) throw new Error('ZIP no disponible.');
  const chunks = [];
  let received = 0;
  for await (const chunk of response.body) {
    received += chunk.length;
    if (received > sizeBytes) throw new Error('ZIP inválido.');
    chunks.push(chunk);
  }
  if (received !== sizeBytes) throw new Error('ZIP incompleto.');
  const zip = await yauzl.fromBufferPromise(Buffer.concat(chunks), { lazyEntries: true, autoClose: false, strictFileNames: true });
  const seen = new Set();
  const files = new Set();
  let extracted = 0;
  try {
    if (zip.entryCount > 4096) throw new Error('Demasiados archivos.');
    for await (const entry of zip.eachEntry()) {
      const name = entry.fileName.replace(/\/$/, '');
      const directory = entry.fileName.endsWith('/');
      const mode = (entry.externalFileAttributes >>> 16) & 0o170000;
      if (seen.has(name.toLowerCase()) || name.split('/').some(part => !part || part === '.' || part === '..' || unsafeFilename.test(part) || /[. ]$/.test(part))
          || ![0, 0o100000, 0o040000].includes(mode) || (entry.generalPurposeBitFlag & 1)
          || !(directory && ['config', 'config/fancymenu'].includes(name) || name.startsWith('config/fancymenu/'))) throw new Error('Ruta inválida.');
      extracted += entry.uncompressedSize;
      if (extracted > 256 * 1024 ** 2) throw new Error('ZIP demasiado grande.');
      seen.add(name.toLowerCase());
      if (!directory) {
        files.add(name);
        if (name === 'config/fancymenu/customization/tdtl-main.txt' || name === 'config/fancymenu/customization/tdt-return-to-menu.txt') {
          if (entry.uncompressedSize > 2 * 1024 ** 2) throw new Error('Layout demasiado grande.');
          const chunks = [];
          for await (const chunk of await zip.openReadStreamPromise(entry)) chunks.push(chunk);
          const layout = Buffer.concat(chunks).toString('utf8');
          const valid = name.endsWith('tdtl-main.txt')
            ? /(?:instance_identifier\s*=\s*tdt_join|label\s*=\s*Entrar)(?:\r?\n|$)/.test(layout)
            : /layout-meta\s*\{[^}]*\bidentifier\s*=/.test(layout);
          if (!valid) throw new Error('Layout incompatible: ' + name);
        }
      }
    }
    for (const name of ['tdtl-main.txt', 'tdt-return-to-menu.txt']) {
      if (!files.has('config/fancymenu/customization/' + name)) throw new Error('Falta ' + name);
    }
    return sizeBytes;
  } finally {
    zip.close();
  }
}

function summarizePublication(item) {
  return {
    id: item.id,
    version: item.version,
    createdAt: item.createdAt,
    profileIds: Object.fromEntries(gameVisualProfiles.map(profile => {
      const id = Number(item.profiles?.[profile]?.id);
      return [profile, Number.isSafeInteger(id) && id > 0 ? id : null];
    })),
    backgroundUrl: getR2PublicUrl(publicationBackgroundKey(item)),
    forgeUrl: item.settings?.forge?.game_url ?? null,
    serverAddress: item.settings?.serverAddress ?? null,
    fancyMenuEnabled: item.settings?.fancyMenu?.enabled === true,
    fancyMenuConfigUrl: getR2PublicUrl(item.settings?.fancyMenu?.objectKey),
  };
}

export async function listGamePublication(_req, res) {
  res.set('Cache-Control', 'private, no-store');
  const item = await latestGamePublication();
  const rows = await models.GamePublications.findAll({
    attributes: ['id', 'version', 'createdAt'], order: [['createdAt', 'DESC'], ['id', 'DESC']],
  });
  return res.json({ publication: item ? summarizePublication(item) : null, history: rows });
}

export async function publishGameManifest(req, res) {
  const { version, backgroundUrl, forgeUrl, serverAddress, fancyMenuEnabled, fancyMenuConfigUrl } = req.body ?? {};
  if (typeof version !== 'string' || !versionPattern.test(version)) {
    return res.status(400).json({ message: 'Indica una versión con tres números, por ejemplo 4.0.0.' });
  }
  if (fancyMenuEnabled !== undefined && typeof fancyMenuEnabled !== 'boolean') {
    return res.status(400).json({ message: 'Estado de FancyMenu inválido.' });
  }
  let menuConfig;
  if (fancyMenuConfigUrl !== undefined) {
    if (typeof fancyMenuConfigUrl !== 'string') return res.status(400).json({ message: 'URL de FancyMenu inválida.' });
    const url = fancyMenuConfigUrl.trim();
    const key = url ? getGameAssetKey(url, /\.zip$/i) : null;
    if (url && (!key || !/^tdt-system\/gameVersions\/fancyMenu\/[a-f0-9-]{36}\.zip$/i.test(key))) {
      return res.status(400).json({ message: 'Sube el ZIP de FancyMenu desde el formulario.' });
    }
    try {
      menuConfig = key ? { objectKey: key, sizeBytes: await inspectMenuZip(key) } : {};
      if (menuConfig.sizeBytes > 64 * 1024 ** 2 || (key && menuConfig.sizeBytes < 22)) throw new Error();
    } catch {
      return res.status(422).json({ message: 'El ZIP de FancyMenu debe incluir config/fancymenu/customization/tdtl-main.txt y tdt-return-to-menu.txt y pesar hasta 64 MiB.' });
    }
  }
  let backgroundObjectKey;
  if (backgroundUrl !== undefined) {
    if (typeof backgroundUrl !== 'string') return res.status(400).json({ message: 'La URL del fondo debe ser texto.' });
    const url = backgroundUrl.trim();
    backgroundObjectKey = url ? getGameAssetKey(url, /\.(png|jpe?g)$/i) : null;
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

      let mods = await models.GameMods.findAll({
        order: [['id', 'ASC']], limit: 1001, transaction, lock: true,
      });
      if (mods.length > 1000) throw new InvalidPublication('El manifiesto admite hasta 1,000 mods habilitados.');
      const previous = await latestGamePublication(transaction);
      const fancyMenu = {
        ...(menuConfig ?? previous?.settings?.fancyMenu ?? {}),
        enabled: fancyMenuEnabled ?? previous?.settings?.fancyMenu?.enabled ?? false,
      };
      const containsFancyMenu = mod => (checked.get(mod.id) ?? storedMetadata(mod))?.modules?.some(module => module.id === 'fancymenu');
      if (fancyMenu.enabled && (!fancyMenu.objectKey || !mods.some(containsFancyMenu))) {
        throw new InvalidPublication('Habilita FancyMenu en Mods y sube su ZIP de configuración.');
      }
      if (!fancyMenu.enabled) mods = mods.filter(mod => !containsFancyMenu(mod));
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
      const first = visuals[0];
      const commonForge = forge ?? previous?.settings?.forge ?? {
        game_version: first.game_version,
        game_url: first.game_url,
        game_size_bytes: first.game_size_bytes,
        java_major: first.java_major,
        loader: first.loader,
        loader_version: first.loader_version,
      };
      // El Forge común de la publicación es independiente de los metadatos históricos de los ZIP visuales.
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
        fancyMenu,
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

export async function deleteOldGamePublication(req, res) {
  const id = req.params.id;
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) {
    return res.status(400).json({ message: 'Publicación inválida.' });
  }
  const result = await db.transaction(async transaction => {
    const latest = await models.GamePublications.findOne({
      attributes: ['id'], order: [['createdAt', 'DESC'], ['id', 'DESC']], transaction, lock: true,
    });
    if (latest?.id === id) return 409;
    return await models.GamePublications.destroy({ where: { id }, transaction }) ? 204 : 404;
  });
  if (result === 409) return res.status(409).json({ message: 'La publicación vigente se conserva. Publica otra revisión para retirarla.' });
  if (result === 404) return res.status(404).json({ message: 'La publicación ya no existe.' });
  return res.sendStatus(204);
}
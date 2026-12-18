import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { open, unlink } from 'node:fs/promises';
import { HeadObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Op, UniqueConstraintError } from 'sequelize';
import { db, models } from '../../../models/index.js';
import { gameVisualProfiles } from '../../../models/gameVersions.model.js';
import { getR2PublicUrl, latestGamePublication } from '../../launcher/gameVersionsController.js';
import { normalizeMinecraftServerAddress } from '../../../utils/minecraftServerAddress.js';

const defaultForge = 'https://maven.minecraftforge.net/net/minecraftforge/forge/1.21.1-52.1.20/forge-1.21.1-52.1.20-installer.jar';
const versionPattern = /^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/;

export function getObjectKey(input, extension) {
  const base = process.env.R2_PUBLIC_URL?.replace(/\/+$/, '');
  if (typeof input !== 'string' || input.length > 2048 || !base) return null;
  try {
    if (!input.startsWith(base + '/')) return null;
    const key = decodeURIComponent(new URL(input).pathname.slice(new URL(base).pathname.replace(/\/+$/, '').length + 1));
    if (!extension.test(key) || key.length > 1024) return null;
    return getR2PublicUrl(key) === new URL(input).href ? key : null;
  } catch {
    return null;
  }
}

const assetPrefix = 'tdt-system/gameVersions/';

export function getGameAssetKey(input, extension) {
  const key = getObjectKey(input, extension);
  return key?.startsWith(assetPrefix) ? key : null;
}
export const backgroundUploadLimit = 8 * 1024 ** 2;
const r2UploadLimit = (5 * 1024 - 5) * 1024 ** 2;
const forgeInstallerName = /^forge-(\d+\.\d+(?:\.\d+)?)-(\d+\.\d+\.\d+)-installer\.jar$/;

export function createR2Client() {
  return new S3Client({
    region: 'auto',
    requestChecksumCalculation: 'WHEN_REQUIRED',
    endpoint: process.env.R2_ENDPOINT,
    credentials: {
      accessKeyId: process.env.R2_ACCESS_KEY,
      secretAccessKey: process.env.R2_SECRET_KEY,
    },
  });
}

export async function getObjectSize(key) {
  const client = createR2Client();
  try {
    const { ContentLength } = await client.send(new HeadObjectCommand({
      Bucket: process.env.R2_BUCKET, Key: key,
    }), { abortSignal: AbortSignal.timeout(8_000) });
    if (!Number.isSafeInteger(ContentLength) || ContentLength < 1) throw new Error('Tamaño de archivo inválido');
    return ContentLength;
  } finally {
    client.destroy();
  }
}

export async function listReleaseAssets(_req, res) {
  res.set('Cache-Control', 'private, no-store');
  const client = createR2Client();
  const latest = new Map();
  const abortSignal = AbortSignal.timeout(10_000);
  try {
    let token;
    do {
      const page = await client.send(new ListObjectsV2Command({
        Bucket: process.env.R2_BUCKET, Prefix: assetPrefix, ContinuationToken: token,
      }), { abortSignal });
      for (const { Key, LastModified, Size } of page.Contents ?? []) {
        if (!Key || !LastModified || !Size) continue;
        const [folder, name, ...rest] = Key.slice(assetPrefix.length).split('/');
        const filename = name ?? folder;
        if (rest.length) continue;
        let slot;
        if (/\.zip$/i.test(filename)) {
          if (name && !gameVisualProfiles.includes(folder)) continue;
          slot = name ? folder : 'sharedZip';
        } else if (/\.(png|jpe?g)$/i.test(filename) && Size <= backgroundUploadLimit) {
          if (name && folder !== 'backgrounds') continue;
          slot = 'background';
        } else {
          continue;
        }
        const url = getR2PublicUrl(Key);
        if (!url) continue;
        const current = latest.get(slot);
        if (!current || LastModified > current.date || (+LastModified === +current.date && url > current.url)) {
          latest.set(slot, { url, date: LastModified });
        }
      }
      token = page.NextContinuationToken;
    } while (token);
    return res.json(Object.fromEntries([...latest].map(([slot, { url }]) => [slot, url])));
  } catch (error) {
    console.error('No se pudieron consultar los archivos de versiones en R2:', error.message);
    return res.status(502).json({ message: 'No se pudieron consultar los archivos recientes de R2.' });
  } finally {
    client.destroy();
  }
}

export async function signModpackUpload(req, res) {
  const { profile } = req.params;
  const { size } = req.body ?? {};
  if (!gameVisualProfiles.includes(profile)) {
    return res.status(400).json({ message: 'Perfil de instalación inválido.' });
  }
  if (!Number.isSafeInteger(size) || size < 22 || size > r2UploadLimit) {
    return res.status(400).json({ message: 'Selecciona un ZIP de hasta 5115 MiB.' });
  }

  const key = assetPrefix + profile + '/' + randomUUID() + '.zip';
  return signReleaseUpload(res, key, size, 'application/zip');
}

export async function signFancyMenuUpload(req, res) {
  const { size } = req.body ?? {};
  if (!Number.isSafeInteger(size) || size < 22 || size > 64 * 1024 ** 2) {
    return res.status(400).json({ message: 'Selecciona un ZIP de hasta 64 MiB.' });
  }
  return signReleaseUpload(res, assetPrefix + 'fancyMenu/' + randomUUID() + '.zip', size, 'application/zip');
}

export async function signForgeUpload(req, res) {
  const { name, size } = req.body ?? {};
  if (typeof name !== 'string' || name.length > 255 || !forgeInstallerName.test(name) || name.trim() !== name) {
    return res.status(400).json({ message: 'Selecciona el JAR de Forge con su nombre original: forge-<Minecraft>-<Forge>-installer.jar.' });
  }
  if (!Number.isSafeInteger(size) || size < 22 || size > r2UploadLimit) {
    return res.status(400).json({ message: 'El tamaño del instalador de Forge es inválido.' });
  }

  const key = assetPrefix + 'forge/' + randomUUID() + '/' + name;
  return signReleaseUpload(res, key, size, 'application/java-archive');
}

export async function signReleaseUpload(res, key, size, contentType) {
  res.set('Cache-Control', 'private, no-store');
  const client = createR2Client();
  try {
    const url = getR2PublicUrl(key);
    if (!url) throw new Error('Falta configurar la URL pública de R2.');
    const uploadUrl = await getSignedUrl(client, new PutObjectCommand({
      Bucket: process.env.R2_BUCKET,
      Key: key,
      ContentType: contentType,
      ContentLength: size,
      IfNoneMatch: '*',
    }), {
      expiresIn: 3_600,
      signableHeaders: new Set(['content-type', 'content-length', 'if-none-match']),
    });
    return res.json({ url, uploadUrl, contentType });
  } catch (error) {
    console.error('No se pudo autorizar la subida de un archivo de la versión a R2:', error.message);
    return res.status(502).json({ message: 'No se pudo preparar la subida directa a R2.' });
  } finally {
    client.destroy();
  }
}

export async function uploadReleaseBackground(req, res) {
  const file = req.file;
  if (!file) return res.status(400).json({ message: 'Selecciona un archivo.' });

  const client = createR2Client();
  let stream;
  try {
    const extension = /\.(png|jpe?g)$/i.exec(file.originalname)?.[1].toLowerCase();
    const header = Buffer.alloc(8);
    const handle = await open(file.path, 'r');
    try {
      await handle.read(header, 0, header.length, 0);
    } finally {
      await handle.close();
    }
    const validPng = extension === 'png' && header.toString('hex') === '89504e470d0a1a0a';
    const validJpeg = (extension === 'jpg' || extension === 'jpeg') && header.readUIntBE(0, 3) === 0xffd8ff;
    if (!validPng && !validJpeg) {
      return res.status(422).json({ message: 'Selecciona una imagen PNG o JPG válida.' });
    }
    const key = assetPrefix + 'backgrounds/' + randomUUID() + '.' + extension;
    const url = getR2PublicUrl(key);
    if (!url) throw new Error('Falta configurar la URL pública de R2.');
    stream = createReadStream(file.path);
    await client.send(new PutObjectCommand({
      Bucket: process.env.R2_BUCKET,
      Key: key,
      Body: stream,
      ContentLength: file.size,
      ContentType: validPng ? 'image/png' : 'image/jpeg',
    }), { abortSignal: AbortSignal.timeout(180_000) });
    return res.status(201).json({ url });
  } catch (error) {
    console.error('No se pudo subir el archivo de la versión a R2:', error.message);
    return res.status(502).json({ message: 'No se pudo guardar el archivo en R2.' });
  } finally {
    if (stream && !stream.closed) {
      await new Promise(resolve => {
        stream.once('close', resolve);
        stream.destroy();
      });
    }
    client.destroy();
    await unlink(file.path).catch(error => console.error('No se pudo eliminar el archivo temporal:', error.message));
  }
}

function getDefaultForgeUrl() {
  return process.env.LAUNCHER_FORGE_URL || defaultForge;
}

export function resolveForgeUrl(input) {
  const configured = getDefaultForgeUrl();
  if (typeof input !== 'string' || input.length > 2048) return null;
  const url = URL.parse(input.trim() || configured);
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) return null;
  const match = forgeInstallerName.exec(url.pathname.split('/').at(-1));
  if (!match) return null;
  const [, minecraft, forge] = match;
  const release = `${minecraft}-${forge}`;
  const official = `https://maven.minecraftforge.net/net/minecraftforge/forge/${release}/forge-${release}-installer.jar`;
  const isR2 = Boolean(getGameAssetKey(url.href, /\.jar$/i));
  if (url.href !== URL.parse(configured)?.href && url.href !== official && !isR2) return null;
  return { url, minecraft, forge };
}

export async function getForge({ url, minecraft, forge }) {
  const response = await fetch(url, { method: 'HEAD', redirect: 'error', signal: AbortSignal.timeout(8_000) });
  const size = Number(response.headers.get('content-length'));
  if (!response.ok || !Number.isSafeInteger(size) || size < 1) throw new Error('Tamaño de Forge inválido');

  return {
    game_version: minecraft, game_url: url.href, game_size_bytes: size,
    loader: 'forge', loader_version: forge, java_major: 21,
  };
}

function summarize(row) {
  return {
    id: row.id,
    profile: row.profile,
    version: row.version,
    url: getR2PublicUrl(row.modpack_object_key),
    published: row.published,
    loaderVersion: row.loader_version,
    serverAddress: row.server_address ?? null,
    backgroundUrl: getR2PublicUrl(row.background_object_key),
  };
}

function parseReleaseId(value) {
  if (!/^[1-9]\d{0,9}$/.test(value)) return null;
  const id = Number(value);
  return id <= 0xffffffff ? id : null;
}

function suggestVersion(rows) {
  const latestVersion = rows.reduce((latest, { version }) => {
    if (!versionPattern.test(version)) return latest;
    const parts = version.split('.').map(Number);
    if (!latest) return parts;
    const compare = parts[0] - latest[0] || parts[1] - latest[1] || parts[2] - latest[2];
    return compare > 0 ? parts : latest;
  }, null);
  const [major, minor, patch] = latestVersion ?? [3, 1, 2];
  const next = [major, minor, patch + 1].join('.');
  return versionPattern.test(next) ? next : null;
}

export async function listReleases(_req, res) {
  res.set('Cache-Control', 'private, no-store');
  const rows = await models.GameVersions.findAll({
    attributes: ['id', 'version', 'profile', 'published', 'modpack_object_key', 'loader_version', 'server_address', 'background_object_key'],
    order: [['id', 'DESC']],
  });
  const nextVersions = Object.fromEntries(gameVisualProfiles.map(profile => [
    profile, suggestVersion(rows.filter(row => row.profile === profile)),
  ]));
  return res.json({ releases: rows.map(summarize), profiles: gameVisualProfiles, nextVersions, defaultForgeUrl: getDefaultForgeUrl() });
}

async function latestSetting(profile, field) {
  const where = { [field]: { [Op.ne]: null } };
  const latest = { attributes: [field], order: [['id', 'DESC']] };
  const previous = await models.GameVersions.findOne({ ...latest, where: { ...where, profile } })
    ?? await models.GameVersions.findOne({ ...latest, where });
  return previous?.[field] ?? null;
}

export async function createRelease(req, res) {
  const { profile, url, forgeUrl = '', serverAddress = '', backgroundUrl = '', published = false, version: requestedVersion } = req.body ?? {};
  if (!gameVisualProfiles.includes(profile)) {
    return res.status(400).json({ message: 'Selecciona un perfil o una variante visual válida.' });
  }
  const key = getGameAssetKey(typeof url === 'string' ? url.trim() : url, /\.zip$/i);
  if (!key || typeof published !== 'boolean') {
    return res.status(400).json({ message: 'Pega la URL pública de un ZIP del R2 de Tierra de Todos e indica si se publica.' });
  }

  let address;
  try {
    address = normalizeMinecraftServerAddress(serverAddress);
  } catch (error) {
    return res.status(400).json({ message: error.message });
  }

  if (typeof backgroundUrl !== 'string') {
    return res.status(400).json({ message: 'La URL del fondo debe ser texto.' });
  }
  const background = backgroundUrl.trim();
  const backgroundKey = background ? getGameAssetKey(background, /\.(png|jpe?g)$/i) : null;
  if (background && !backgroundKey) {
    return res.status(400).json({ message: 'Usa la URL pública de una imagen PNG o JPG del R2 de Tierra de Todos.' });
  }

  const installer = resolveForgeUrl(forgeUrl);
  if (!installer) {
    return res.status(400).json({ message: 'Usa un instalador de Forge del R2 de Tierra de Todos o del repositorio oficial de Forge.' });
  }

  const rows = await models.GameVersions.findAll({
    attributes: ['version'], where: { profile }, raw: true,
  });
  const version = requestedVersion === undefined ? suggestVersion(rows) : requestedVersion;
  if (typeof version !== 'string' || !versionPattern.test(version)) {
    return res.status(400).json({ message: 'Escribe una versión con tres números enteros sin ceros iniciales, por ejemplo 4.0.0.' });
  }
  if (rows.some(row => row.version === version)) {
    return res.status(409).json({ message: 'Esa versión ya existe para el perfil seleccionado.' });
  }

  if (backgroundKey) {
    try {
      if (await getObjectSize(backgroundKey) > backgroundUploadLimit) throw new Error('Imagen demasiado grande.');
    } catch {
      return res.status(422).json({ message: 'Comprueba que el fondo está disponible en R2 y pesa como máximo 8 MB.' });
    }
  }

  let game;
  let size;
  try {
    [game, size] = await Promise.all([getForge(installer), getObjectSize(key)]);
  } catch (error) {
    console.error('No se pudieron verificar los archivos de la versión:', error.message);
    return res.status(422).json({ message: 'No se pudo comprobar el tamaño del ZIP o del instalador de Forge. Revisa que ambos estén disponibles.' });
  }

  if (size > r2UploadLimit) return res.status(422).json({ message: 'El ZIP supera el máximo permitido.' });
  const published_at = published ? new Date() : null;
  address ??= await latestSetting(profile, 'server_address');
  const backgroundObjectKey = backgroundKey ?? await latestSetting(profile, 'background_object_key');

  try {
    const created = await models.GameVersions.create({
      ...game, version, profile, published, published_at, server_address: address, background_object_key: backgroundObjectKey,
      modpack_object_key: key, modpack_size_bytes: size,
    });
    return res.status(201).json({ release: summarize(created), nextVersion: suggestVersion([...rows, created]) });
  } catch (error) {
    if (error instanceof UniqueConstraintError) {
      return res.status(409).json({ message: 'Esa versión ya existe para el perfil seleccionado.' });
    }
    throw error;
  }
}

export async function setReleasePublication(req, res) {
  const id = parseReleaseId(req.params.id);
  const { published } = req.body ?? {};
  if (!id || typeof published !== 'boolean') {
    return res.status(400).json({ message: 'Versión o estado de publicación inválido.' });
  }

  const [changed] = await models.GameVersions.update({
    published, published_at: published ? new Date() : null,
  }, { where: { id, published: !published } });
  if (!changed && !await models.GameVersions.count({ where: { id } })) {
    return res.status(404).json({ message: 'La versión no existe.' });
  }
  return res.json({ id, published });
}

export async function deleteRelease(req, res) {
  const id = parseReleaseId(req.params.id);
  if (!id) {
    return res.status(400).json({ message: 'Versión inválida.' });
  }

  const result = await db.transaction(async transaction => {
    const release = await models.GameVersions.findByPk(id, { transaction, lock: true });
    if (!release) return 404;
    const publication = await latestGamePublication(transaction);
    if (Object.values(publication?.profiles ?? {}).some(profile => Number(profile?.id) === id) ||
        (!publication && release.published)) return 409;
    await release.destroy({ transaction });
    return 204;
  });
  if (result === 404) return res.status(404).json({ message: 'La versión no existe.' });
  if (result === 409) return res.status(409).json({ message: 'La versión visual está en la publicación vigente. Publica otra revisión antes de eliminarla.' });
  return res.status(204).end();
}

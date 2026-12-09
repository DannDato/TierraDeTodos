import { HeadObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { Op, UniqueConstraintError } from 'sequelize';
import { models } from '../../../models/index.js';
import { gameProfiles } from '../../../models/gameVersions.model.js';
import { getR2PublicUrl } from '../../launcher/gameVersionsController.js';
import { normalizeMinecraftServerAddress } from '../../../utils/minecraftServerAddress.js';

const defaultForge = 'https://descargas.dannprod.com/tdt-system/gameVersions/forge-1.21.1-52.1.20-installer.jar';
const versionPattern = /^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/;

function getObjectKey(input, extension) {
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

async function getObjectSize(key) {
  const client = new S3Client({
    region: 'auto',
    endpoint: process.env.R2_ENDPOINT,
    credentials: {
      accessKeyId: process.env.R2_ACCESS_KEY,
      secretAccessKey: process.env.R2_SECRET_KEY,
    },
  });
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

function getDefaultForgeUrl() {
  return process.env.LAUNCHER_FORGE_URL || defaultForge;
}

function resolveForgeUrl(input) {
  const configured = getDefaultForgeUrl();
  if (typeof input !== 'string' || input.length > 2048) return null;
  const url = URL.parse(input.trim() || configured);
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) return null;
  const match = /^forge-(\d+\.\d+(?:\.\d+)?)-(\d+\.\d+\.\d+)-installer\.jar$/.exec(url.pathname.split('/').at(-1));
  if (!match) return null;
  const [, minecraft, forge] = match;
  const release = `${minecraft}-${forge}`;
  const official = `https://maven.minecraftforge.net/net/minecraftforge/forge/${release}/forge-${release}-installer.jar`;
  const r2 = URL.parse(process.env.R2_PUBLIC_URL ?? '');
  const isR2 = r2 && url.origin === r2.origin && url.pathname.startsWith(r2.pathname.replace(/\/+$/, '') + '/');
  if (url.href !== URL.parse(configured)?.href && url.href !== official && !isR2) return null;
  return { url, minecraft, forge };
}

async function getForge({ url, minecraft, forge }) {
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
  const nextVersions = Object.fromEntries(gameProfiles.map(profile => [
    profile, suggestVersion(rows.filter(row => row.profile === profile)),
  ]));
  return res.json({ releases: rows.map(summarize), profiles: gameProfiles, nextVersions, defaultForgeUrl: getDefaultForgeUrl() });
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
  if (!gameProfiles.includes(profile)) {
    return res.status(400).json({ message: 'Selecciona Calidad, Equilibrado o Rendimiento.' });
  }
  const key = getObjectKey(typeof url === 'string' ? url.trim() : url, /\.zip$/i);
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
  const backgroundKey = background ? getObjectKey(background, /\.(png|jpe?g)$/i) : null;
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
      if (await getObjectSize(backgroundKey) > 8 * 1024 ** 2) throw new Error('Imagen demasiado grande.');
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

  const removed = await models.GameVersions.destroy({ where: { id } });
  if (!removed) {
    return res.status(404).json({ message: 'La versión no existe.' });
  }
  return res.status(204).end();
}

import { HeadObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { Op, UniqueConstraintError } from 'sequelize';
import { models } from '../../../models/index.js';
import { gameProfiles } from '../../../models/gameVersions.model.js';
import { getModpackUrl } from '../../launcher/gameVersionsController.js';
import { normalizeMinecraftServerAddress } from '../../../utils/minecraftServerAddress.js';

const defaultForge = 'https://descargas.dannprod.com/tdt-system/gameVersions/forge-1.21.1-52.1.20-installer.jar';
const versionPattern = /^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/;

function getModpackKey(input) {
  const base = process.env.R2_PUBLIC_URL?.replace(/\/+$/, '');
  if (typeof input !== 'string' || input.length > 2048 || !base) return null;
  try {
    if (!input.startsWith(base + '/')) return null;
    const key = decodeURIComponent(new URL(input).pathname.slice(new URL(base).pathname.replace(/\/+$/, '').length + 1));
    if (!/\.zip$/i.test(key) || key.length > 1024) return null;
    return getModpackUrl(key) === new URL(input).href ? key : null;
  } catch {
    return null;
  }
}

async function getModpackSize(key) {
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
    if (!Number.isSafeInteger(ContentLength) || ContentLength < 1) throw new Error('Tamaño de ZIP inválido');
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
    url: getModpackUrl(row.modpack_object_key),
    published: row.published,
    loaderVersion: row.loader_version,
    serverAddress: row.server_address ?? null,
  };
}

function parseReleaseId(value) {
  if (!/^[1-9]\d{0,9}$/.test(value)) return null;
  const id = Number(value);
  return id <= 0xffffffff ? id : null;
}

export async function listReleases(_req, res) {
  res.set('Cache-Control', 'private, no-store');
  const rows = await models.GameVersions.findAll({
    attributes: ['id', 'version', 'profile', 'published', 'modpack_object_key', 'loader_version', 'server_address'],
    order: [['id', 'DESC']],
  });
  return res.json({ releases: rows.map(summarize), profiles: gameProfiles, defaultForgeUrl: getDefaultForgeUrl() });
}

export async function createRelease(req, res) {
  const { profile, url, forgeUrl = '', serverAddress = '', published = false } = req.body ?? {};
  if (!gameProfiles.includes(profile)) {
    return res.status(400).json({ message: 'Selecciona Calidad, Equilibrado o Rendimiento.' });
  }
  const key = getModpackKey(typeof url === 'string' ? url.trim() : url);
  if (!key || typeof published !== 'boolean') {
    return res.status(400).json({ message: 'Pega la URL pública de un ZIP del R2 de Tierra de Todos e indica si se publica.' });
  }

  let address;
  try {
    address = normalizeMinecraftServerAddress(serverAddress);
  } catch (error) {
    return res.status(400).json({ message: error.message });
  }

  const installer = resolveForgeUrl(forgeUrl);
  if (!installer) {
    return res.status(400).json({ message: 'Usa un instalador de Forge del R2 de Tierra de Todos o del repositorio oficial de Forge.' });
  }

  let game;
  let size;
  try {
    [game, size] = await Promise.all([getForge(installer), getModpackSize(key)]);
  } catch (error) {
    console.error('No se pudieron verificar los archivos de la versión:', error.message);
    return res.status(422).json({ message: 'No se pudo comprobar el tamaño del ZIP o del instalador de Forge. Revisa que ambos estén disponibles.' });
  }

  const rows = await models.GameVersions.findAll({
    attributes: ['version'], where: { profile }, raw: true,
  });
  const [major, minor, patch] = rows.reduce((latest, { version }) => {
    if (!versionPattern.test(version)) return latest;
    const parts = version.split('.').map(Number);
    const compare = parts[0] - latest[0] || parts[1] - latest[1] || parts[2] - latest[2];
    return compare > 0 ? parts : latest;
  }, [3, 1, 2]);
  const version = [major, minor, patch + 1].join('.');
  const published_at = published ? new Date() : null;
  if (!address) {
    const withAddress = { server_address: { [Op.ne]: null } };
    const latest = { attributes: ['server_address'], order: [['id', 'DESC']] };
    const previous = await models.GameVersions.findOne({ ...latest, where: { ...withAddress, profile } })
      ?? await models.GameVersions.findOne({ ...latest, where: withAddress });
    address = previous?.server_address ?? null;
  }

  try {
    const created = await models.GameVersions.create({
      ...game, version, profile, published, published_at, server_address: address,
      modpack_object_key: key, modpack_size_bytes: size,
    });
    return res.status(201).json({ release: summarize(created) });
  } catch (error) {
    if (error instanceof UniqueConstraintError) {
      return res.status(409).json({ message: 'Se creó otra versión al mismo tiempo. Vuelve a guardar.' });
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

import { randomUUID } from 'node:crypto';
import { DeleteObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { UniqueConstraintError } from 'sequelize';
import { db, models } from '../../../models/index.js';
import { createR2Client, getObjectKey, signReleaseUpload } from './gameVersionsController.js';
import { launcherReleaseResponse } from '../../launcher/launcherReleasesController.js';

const prefix = 'tdt-system/launcher/';
const installerName = /^TDT-Setup-((?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8}))\.exe$/;
const objectPattern = /^tdt-system\/launcher\/[0-9a-f-]{36}\/TDT-Setup-[0-9]+\.[0-9]+\.[0-9]+\.exe$/;
const maxSize = 1024 ** 3;
const validSize = size => Number.isSafeInteger(size) && size >= 64 && size <= maxSize;
const duplicate = 'Esa versión ya está publicada. Incrementa la versión en package.json y genera otro instalador.';

export async function signLauncherUpload(req, res, next) {
  const { name, size } = req.body ?? {};
  const match = typeof name === 'string' && installerName.exec(name);
  if (!match || match[0] !== name || !validSize(size)) {
    return res.status(400).json({ message: 'Selecciona el archivo TDT-Setup-X.Y.Z.exe generado por electron-builder (hasta 1 GiB).' });
  }
  try {
    if (await models.LauncherVersions.findOne({ where: { version: match[1] } })) {
      return res.status(409).json({ message: duplicate });
    }
    const key = prefix + randomUUID() + '/' + name;
    return signReleaseUpload(res, key, size, 'application/octet-stream');
  } catch (error) {
    return next(error);
  }
}

export async function publishLauncherRelease(req, res, next) {
  const { url, size } = req.body ?? {};
  const objectKey = getObjectKey(url, objectPattern);
  const match = objectKey && installerName.exec(objectKey.split('/').at(-1));
  if (!match || !validSize(size)) {
    return res.status(400).json({ message: 'Sube un instalador de TDT antes de publicar.' });
  }

  try {
    const existing = await models.LauncherVersions.findOne({ where: { version: match[1] } });
    if (existing) {
      if (existing.objectKey !== objectKey || Number(existing.sizeBytes) !== size) {
        return res.status(409).json({ message: duplicate });
      }
      return res.json({ release: { id: existing.id, ...launcherReleaseResponse(existing) } });
    }
  } catch (error) {
    return next(error);
  }

  const client = createR2Client();
  try {
    const { Body, ContentRange } = await client.send(new GetObjectCommand({
      Bucket: process.env.R2_BUCKET, Key: objectKey, Range: 'bytes=0-4095',
    }), { abortSignal: AbortSignal.timeout(10_000) });
    const header = Buffer.from(await Body.transformToByteArray());
    const peOffset = header.length >= 64 ? header.readUInt32LE(60) : 0;
    const validExe = peOffset >= 64 && peOffset <= header.length - 4
      && header.readUInt16LE(0) === 0x5a4d && header.readUInt32LE(peOffset) === 0x4550;
    if (!validExe || Number(ContentRange?.split('/').at(-1)) !== size) {
      return res.status(400).json({ code: 'invalid_installer', message: 'El archivo subido está incompleto o no es un ejecutable de Windows válido.' });
    }
  } catch (error) {
    if (error.$metadata?.httpStatusCode === 404) {
      return res.status(400).json({ code: 'missing_installer', message: 'El instalador todavía no está en R2. Vuelve a subirlo.' });
    }
    console.error('No se pudo verificar el instalador de TDT en R2:', error.name);
    return res.status(502).json({ message: 'No se pudo verificar el instalador en R2.' });
  } finally {
    client.destroy();
  }

  try {
    const release = await models.LauncherVersions.create({ version: match[1], objectKey, sizeBytes: size });
    return res.status(201).json({ release: { id: release.id, ...launcherReleaseResponse(release) } });
  } catch (error) {
    if (error instanceof UniqueConstraintError) return res.status(409).json({ message: duplicate });
    return next(error);
  }
}

export async function listLauncherReleases(_req, res) {
  res.set('Cache-Control', 'private, no-store');
  const releases = await models.LauncherVersions.findAll({ order: [['id', 'DESC']] });
  return res.json({ releases: releases.map(release => ({ id: release.id, ...launcherReleaseResponse(release) })) });
}

export async function deleteOldLauncherRelease(req, res) {
  if (!/^[1-9][0-9]{0,9}$/.test(req.params.id)) return res.status(400).json({ message: 'Versión inválida.' });
  const id = Number(req.params.id);
  try {
    const result = await db.transaction(async transaction => {
      const latest = await models.LauncherVersions.findOne({ order: [['id', 'DESC']], transaction, lock: true });
      if (latest?.id === id) return 409;
      const release = await models.LauncherVersions.findByPk(id, { transaction, lock: true });
      if (!release) return 404;
      if (!objectPattern.test(release.objectKey)) throw new Error('Clave del instalador inválida.');
      const client = createR2Client();
      try {
        await client.send(new DeleteObjectCommand({ Bucket: process.env.R2_BUCKET, Key: release.objectKey }), {
          abortSignal: AbortSignal.timeout(15_000),
        });
      } finally { client.destroy(); }
      await release.destroy({ transaction });
      return 204;
    });
    if (result === 404) return res.status(404).json({ message: 'La versión ya no existe.' });
    if (result === 409) return res.status(409).json({ message: 'El instalador vigente se conserva. Publica otro antes de eliminarlo.' });
    return res.sendStatus(204);
  } catch (error) {
    console.error('No se pudo eliminar la versión de TDT:', error.name);
    return res.status(502).json({ message: 'No se pudo eliminar el instalador. Vuelve a intentarlo.' });
  }
}
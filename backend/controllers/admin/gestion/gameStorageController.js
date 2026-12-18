import { createHash, randomUUID } from 'node:crypto';
import { unlink } from 'node:fs/promises';
import { DeleteObjectsCommand, ListObjectsV2Command } from '@aws-sdk/client-s3';
import { db, models } from '../../../models/index.js';
import { createR2Client } from './gameVersionsController.js';

const prefixes = ['tdt-system/gameVersions/', 'tdt-system/launcher/'];
const confirmation = 'VACIAR R2 TDT';
const previews = new Map();
let activeWrites = 0;
let writeRevision = 0;
let resetting = false;

export function withGameStorageWrite(handler) {
  return async (req, res, next) => {
    if (resetting) {
      if (req.file?.path) await unlink(req.file.path).catch(() => {});
      return res.status(409).json({ message: 'Se está vaciando el almacenamiento de TDT. Inténtalo después.' });
    }
    activeWrites++;
    writeRevision++;
    try {
      return await handler(req, res, next);
    } finally {
      activeWrites--;
    }
  };
}

async function listScopedObjects(client) {
  const objects = [];
  for (const prefix of prefixes) {
    let token;
    do {
      const page = await client.send(new ListObjectsV2Command({
        Bucket: process.env.R2_BUCKET, Prefix: prefix, ContinuationToken: token,
      }), { abortSignal: AbortSignal.timeout(20_000) });
      for (const object of page.Contents ?? []) {
        if (typeof object.Key === 'string' && object.Key.startsWith(prefix)) objects.push({ Key: object.Key });
      }
      token = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (token);
  }
  return objects;
}

const objectDigest = objects => createHash('sha256').update(JSON.stringify(objects.map(object => object.Key).sort())).digest('hex');

export async function previewGameStorageReset(req, res) {
  if (resetting || activeWrites) return res.status(409).json({ message: 'Hay operaciones de almacenamiento en curso. Espera antes de preparar el vaciado.' });
  const revision = writeRevision;
  const client = createR2Client();
  try {
    const [objects, mods, publications, profiles, launchers] = await Promise.all([
      listScopedObjects(client),
      models.GameMods.count({ paranoid: false }),
      models.GamePublications.count(),
      models.GameVersions.count(),
      models.LauncherVersions.count(),
    ]);
    if (activeWrites || revision !== writeRevision) return res.status(409).json({ message: 'El almacenamiento cambió. Vuelve a consultar el vaciado.' });
    const nonce = randomUUID();
    const now = Date.now();
    for (const [key, entry] of previews) if (entry.expires <= now) previews.delete(key);
    previews.set(String(req.session.id), { nonce, expires: now + 5 * 60_000, revision, digest: objectDigest(objects) });
    res.set('Cache-Control', 'private, no-store');
    return res.json({ nonce, phrase: confirmation, objects: objects.length, mods, publications, profiles, launchers });
  } finally { client.destroy(); }
}

export async function resetGameStorage(req, res) {
  const session = String(req.session.id);
  const preview = previews.get(session);
  const { nonce, phrase } = req.body ?? {};
  if (phrase !== confirmation || !preview || preview.nonce !== nonce || preview.expires <= Date.now()) {
    return res.status(400).json({ message: 'La confirmación no coincide o expiró. Vuelve a revisar el vaciado.' });
  }
  if (resetting || activeWrites) return res.status(409).json({ message: 'Hay operaciones de publicación o subida en curso. Espera y vuelve a intentar.' });
  previews.delete(session);
  if (preview.revision !== writeRevision) return res.status(409).json({ message: 'El almacenamiento cambió. Vuelve a confirmar el vaciado.' });
  resetting = true;
  writeRevision++;
  let recordsCleared = false;
  let deleted = 0;
  let client;
  try {
    client = createR2Client();
    const objects = await listScopedObjects(client);
    if (objectDigest(objects) !== preview.digest) return res.status(409).json({ message: 'La lista de archivos cambió. Vuelve a confirmar el vaciado.' });
    await db.transaction(async transaction => {
      await models.GamePublications.destroy({ where: {}, transaction });
      await models.GameVersions.destroy({ where: {}, transaction });
      await models.GameMods.destroy({ where: {}, force: true, transaction });
      await models.LauncherVersions.destroy({ where: {}, transaction });
    });
    recordsCleared = true;
    for (let index = 0; index < objects.length; index += 1000) {
      const batch = objects.slice(index, index + 1000);
      const result = await client.send(new DeleteObjectsCommand({
        Bucket: process.env.R2_BUCKET, Delete: { Objects: batch, Quiet: true },
      }), { abortSignal: AbortSignal.timeout(30_000) });
      deleted += batch.length - (result.Errors?.length ?? 0);
      if (result.Errors?.length) throw new Error('R2 rechazó archivos del lote.');
    }
    if ((await listScopedObjects(client)).length) throw new Error('R2 todavía contiene archivos del ámbito de TDT.');
    try { await req.logAction?.({ accion: 'Vaciado de archivos TDT', apartado: 'Publicación', userId: req.user.id, valor: String(deleted), type: 'warning' }); } catch (error) { console.warn('No se pudo registrar el vaciado:', error.name); }
    return res.json({ recordsCleared, deleted });
  } catch (error) {
    console.error('Vaciado de archivos TDT:', error.name);
    return res.status(502).json({
      recordsCleared, deleted,
      message: recordsCleared ? 'Se eliminaron los registros. R2 aún puede contener archivos; vuelve a ejecutar el vaciado para terminar.' : 'No se pudo iniciar el vaciado. Vuelve a intentarlo.',
    });
  } finally {
    client?.destroy();
    resetting = false;
  }
}

import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { unlink } from 'node:fs/promises';
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { officialModDownload } from '../../../utils/officialModDownload.js';
import { db, models } from '../../../models/index.js';
import { gameModsPrefix } from '../../../models/gameMods.model.js';
import { createR2Client, resolveForgeUrl } from './gameVersionsController.js';
import { latestGamePublication } from '../../launcher/gameVersionsController.js';
import { inspectForgeJar, checkForgeTarget, ModValidationError } from '../../../utils/forgeModMetadata.js';

export { modUploadLimit } from '../../../utils/forgeModMetadata.js';
const jarName = /^[^\\/:*?"<>|\u0000-\u001f]{1,251}\.jar$/i;
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function serialize(mod) {
  return { id: mod.id, name: mod.name, description: mod.description ?? null, fileName: mod.file_name, sizeBytes: Number(mod.size_bytes), enabled: !mod.deletedAt, checkedForForge: Boolean(mod.forge_metadata) };
}

export async function listMods(req, res) {
  res.set('Cache-Control', 'private, no-store');
  const mods = await models.GameMods.findAll({
    paranoid: req.query.includeDisabled !== 'true',
    order: [['deletedAt', 'ASC'], ['createdAt', 'DESC'], ['id', 'DESC']],
  });
  return res.json({ mods: mods.map(serialize) });
}

export async function uploadMod(req, res) {
  const file = req.file;
  if (!file) return res.status(400).json({ message: 'Selecciona un archivo .jar.' });

  let client;
  let stream;
  try {
    // Los nombres del multipart llegan como bytes Latin-1 a través de Multer.
    const bytes = Buffer.from(file.originalname, 'latin1');
    const decoded = bytes.toString('utf8');
    const fileName = decoded.includes('\uFFFD') ? file.originalname : decoded;
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    if (description.length > 500) {
      return res.status(422).json({ message: 'La descripción admite hasta 500 caracteres.' });
    }
    if (!jarName.test(fileName) || file.size < 22) {
      return res.status(422).json({ message: 'Selecciona un archivo .jar válido.' });
    }
    if (!name || name.length > 150) {
      return res.status(422).json({ message: 'Indica un nombre de hasta 150 caracteres.' });
    }

    const metadata = await inspectForgeJar(file.path);
    const publication = await latestGamePublication();
    const sharedForge = publication?.settings?.forge;
    const target = sharedForge ? { minecraft: sharedForge.game_version, forge: sharedForge.loader_version } : resolveForgeUrl('');
    const warnings = target ? checkForgeTarget(metadata, target) : [];
    const id = randomUUID();
    const key = gameModsPrefix + id + '.jar';
    const mod = models.GameMods.build({ id, name, description: description || null, file_name: fileName, object_key: key, size_bytes: file.size, forge_metadata: metadata });
    await mod.validate();
    client = createR2Client();
    stream = createReadStream(file.path);
    await client.send(new PutObjectCommand({
      Bucket: process.env.R2_BUCKET,
      Key: key,
      Body: stream,
      ContentLength: file.size,
      ContentType: 'application/java-archive',
      IfNoneMatch: '*',
    }), { abortSignal: AbortSignal.timeout(180_000) });
    await mod.save();
    return res.status(201).json({ mod: serialize(mod), warnings });
  } catch (error) {
    if (error instanceof ModValidationError) return res.status(422).json({ message: error.message });
    console.error('No se pudo guardar el mod:', error.name);
    return res.status(502).json({ message: 'No se pudo guardar el mod en el catálogo.' });
  } finally {
    if (stream && !stream.closed) {
      await new Promise(resolve => {
        stream.once('close', resolve);
        stream.destroy();
      });
    }
    client?.destroy();
    await unlink(file.path).catch(error => console.error('No se pudo eliminar el JAR temporal:', error.code));
  }
}

export async function updateModDescription(req, res) {
  if (!uuid.test(req.params.id)) return res.status(400).json({ message: 'Identificador de mod inválido.' });
  if (typeof req.body?.description !== 'string' || req.body.description.trim().length > 500) {
    return res.status(422).json({ message: 'La descripción admite hasta 500 caracteres.' });
  }
  const description = req.body.description.trim() || null;
  const options = { where: { id: req.params.id }, paranoid: false };
  const [updated] = await models.GameMods.update({ description }, options);
  if (!updated && !await models.GameMods.count(options)) {
    return res.status(404).json({ message: 'El mod ya no está en el catálogo.' });
  }
  return res.json({ description });
}

export async function downloadMod(req, res) {
  if (!uuid.test(req.params.id)) return res.status(400).json({ message: 'Identificador de mod inválido.' });
  res.set('Cache-Control', 'private, no-store');
  const mod = await models.GameMods.findByPk(req.params.id, { paranoid: false });
  if (!mod) return res.status(404).json({ message: 'El mod no existe.' });
  if (mod.source_url) {
    const url = officialModDownload(mod.source_url);
    if (!url) return res.status(422).json({ message: 'El enlace oficial del mod no es válido.' });
    return res.json({ url });
  }

  const client = createR2Client();
  try {
    const filename = encodeURIComponent(mod.file_name).replace(/[!'()*]/g, character =>
      '%' + character.charCodeAt(0).toString(16).toUpperCase());
    const url = await getSignedUrl(client, new GetObjectCommand({
      Bucket: process.env.R2_BUCKET,
      Key: mod.object_key,
      ResponseContentDisposition: "attachment; filename*=UTF-8''" + filename,
    }), { expiresIn: 60 });
    return res.json({ url });
  } catch (error) {
    console.error('No se pudo preparar la descarga del mod:', error.name);
    return res.status(502).json({ message: 'No se pudo preparar la descarga del mod.' });
  } finally {
    client.destroy();
  }
}

export async function setModAvailability(req, res) {
  const { enabled } = req.body ?? {};
  if (!uuid.test(req.params.id) || typeof enabled !== 'boolean') {
    return res.status(400).json({ message: 'Identificador o estado del mod inválido.' });
  }
  const where = { id: req.params.id };
  if (enabled) await models.GameMods.restore({ where });
  else await models.GameMods.destroy({ where });
  const mod = await models.GameMods.findByPk(req.params.id, { paranoid: false });
  if (!mod) return res.status(404).json({ message: 'El mod no existe.' });
  return res.json({ mod: serialize(mod) });
}

export async function retireMod(req, res) {
  if (!uuid.test(req.params.id)) return res.status(400).json({ message: 'Identificador de mod inválido.' });
  try {
    const result = await db.transaction(async transaction => {
      const mod = await models.GameMods.findByPk(req.params.id, { paranoid: false, transaction, lock: true });
      if (!mod) return 404;
      const publications = await models.GamePublications.findAll({ transaction, attributes: ['id', 'common_mods', 'season'] });
      const read = value => typeof value === 'string' ? JSON.parse(value) : value;
      const referenced = publications.some(publication => [
        ...(read(publication.common_mods) ?? []), ...(read(publication.season)?.mods ?? []),
      ].some(item => item.id === mod.id || (mod.object_key && item.objectKey === mod.object_key)));
      if (referenced) return 409;
      if (mod.object_key) {
        if (mod.object_key !== gameModsPrefix + mod.id + '.jar') throw new Error('Clave del mod inválida.');
        const client = createR2Client();
        try {
          await client.send(new DeleteObjectCommand({ Bucket: process.env.R2_BUCKET, Key: mod.object_key }), {
            abortSignal: AbortSignal.timeout(15000),
          });
        } finally { client.destroy(); }
      }
      await mod.destroy({ force: true, transaction });
      return 204;
    });
    if (result === 404) return res.status(404).json({ message: 'El mod ya no está en el catálogo.' });
    if (result === 409) return res.status(409).json({ message: 'El mod pertenece a una publicación. Deshabilítalo, publica una revisión nueva y elimina las publicaciones anteriores que lo incluyen.' });
    return res.sendStatus(204);
  } catch (error) {
    console.error('No se pudo eliminar el mod:', error.name);
    return res.status(502).json({ message: 'No se pudo eliminar completamente el mod. Vuelve a intentarlo.' });
  }
}

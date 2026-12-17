import { randomUUID } from 'node:crypto';
import { getOwnedR2ImageKey } from '../../helpers/r2ImageKey.js';
import { db, models } from '../../models/index.js';
import { LikesValidationError } from '../../models/likes.model.js';
import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { Op } from 'sequelize';
import { NotifyAll } from '../../helpers/notifications.js';

const imageChecks = {
  'image/jpeg': { extension: 'jpg', valid: bytes => bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255])) && bytes.subarray(-2).equals(Buffer.from([255, 217])) },
  'image/png': { extension: 'png', valid: bytes => bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) && bytes.subarray(-8).equals(Buffer.from('49454e44ae426082', 'hex')) },
  'image/gif': { extension: 'gif', valid: bytes => ['GIF87a', 'GIF89a'].includes(bytes.toString('ascii', 0, 6)) && bytes.at(-1) === 0x3b },
  'image/webp': { extension: 'webp', valid: bytes => bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP' && bytes.readUInt32LE(4) + 8 === bytes.length },
};

class NewsError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const newsIdFrom = input => /^[1-9][0-9]{0,9}$/.test(input ?? '') && Number(input) <= 2147483647 ? Number(input) : null;
const ownsNews = (news, user) => news.reporterId != null && Number(news.reporterId) === Number(user.id);

async function logNews(req, entry) {
  try {
    await req.logAction({ apartado: 'News', userId: req.user?.id, username: req.user?.username, type: 'info', ...entry });
  } catch (error) {
    console.warn('No se pudo guardar el registro de noticias:', error.name);
  }
}

function replyError(res, error) {
  if (error instanceof NewsError || error instanceof LikesValidationError) {
    return res.status(error.status ?? error.statusCode).json({ message: error.message });
  }
  console.error('Error de noticias:', error.name);
  return res.status(500).json({ message: 'No se pudo completar la operación de noticias.' });
}

function readFields(body, current = {}) {
  const read = (field, fallback = '') => {
    const value = body?.[field] ?? current[field] ?? fallback;
    if (typeof value !== 'string') throw new NewsError(400, 'Los datos de la noticia no son válidos.');
    return value.trim();
  };
  const title = read('title');
  const type = read('type', 'NOTICIA').toUpperCase();
  const fecha = read('fecha');
  const description = read('description');
  const note = read('note');
  const date = new Date(fecha + 'T00:00:00Z');
  if (!title || !description) throw new NewsError(400, 'El título y la descripción son obligatorios.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || fecha.slice(0, 4) < '1000'
    || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== fecha) {
    throw new NewsError(400, 'Selecciona una fecha válida.');
  }
  if (title.length > 255 || type.length > 100 || Buffer.byteLength(description) > 65535 || Buffer.byteLength(note) > 65535) {
    throw new NewsError(400, 'El título, tipo, descripción o nota supera la longitud permitida.');
  }
  return { title, type, fecha, description, note: note || null };
}

async function requireNewsType(type, transaction) {
  const entry = await models.catalog.findOne({
    where: { category: 'news_type', key: type, active: 'YES' },
    transaction, lock: transaction.LOCK.SHARE,
  });
  if (!entry) throw new NewsError(400, 'El tipo de noticia no está disponible.');
}

async function getLockedNews(newsId, transaction) {
  const row = await models.news.findByPk(newsId, { transaction, lock: transaction.LOCK.UPDATE });
  if (!row) throw new NewsError(404, 'Noticia no encontrada.');
  return row;
}

function newsResponse(row, user) {
  const { reporterId, ...fields } = row.toJSON();
  return { ...fields, isAuthor: ownsNews(row, user) };
}

class NewsController {
  s3 = () => {
    return new S3Client({
      region: 'auto',
      requestChecksumCalculation: 'WHEN_REQUIRED',
      endpoint: process.env.R2_ENDPOINT,
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY,
        secretAccessKey: process.env.R2_SECRET_KEY,
      },
    });
  };

  async deleteNewsImage(url, newsId) {
    const key = getOwnedR2ImageKey(url, { folder: 'news', ownerId: newsId, stem: 'news' });
    if (!key) return;
    const client = this.s3();
    try {
      await client.send(new DeleteObjectCommand({ Bucket: process.env.R2_BUCKET, Key: key }), { abortSignal: AbortSignal.timeout(8000) });
    } catch (error) {
      console.warn('No se pudo borrar la imagen anterior de la noticia %s: %s', newsId, error.name);
    } finally {
      client.destroy();
    }
  }

  getNews = async (req, res) => {
    try {
      const minDate = new Date();
      minDate.setMonth(minDate.getMonth() - 4);

      const [rows, types] = await Promise.all([
        models.news.findAll({
          where: {
            fecha: {
              [Op.gte]: minDate.toISOString().slice(0, 10)
            }
          },
          order: [['fecha', 'DESC'], ['id', 'DESC']]
        }),
        models.catalog.findAll({
          where: { category: 'news_type', active: 'YES' },
          order: [['sortOrder', 'ASC'], ['name', 'ASC']]
        })
      ]);

      // Si hay usuario autenticado, obtener su id
      const currentUserId = req.user?.id;

      // Cargar likes de noticias en una sola query y hacer join en memoria
      const newsIds = rows.map((r) => r.id);
      const allLikes = newsIds.length > 0
        ? await models.likes.findAll({
            where: { targetType: 'news', targetId: { [Op.in]: newsIds } },
            attributes: ['targetId', 'userId']
          })
        : [];

      const likesByNewsId = new Map();
      for (const like of allLikes) {
        if (!likesByNewsId.has(like.targetId)) likesByNewsId.set(like.targetId, []);
        likesByNewsId.get(like.targetId).push(like.userId);
      }

      const parsedNews = rows.map((row) => {
        const plain = newsResponse(row, req.user);
        const usersWhoLiked = likesByNewsId.get(plain.id) || [];
        const likesCount = usersWhoLiked.length;
        const likedByCurrentUser = currentUserId ? usersWhoLiked.includes(currentUserId) : false;
        return {
          ...plain,
          likesCount,
          likedByCurrentUser
        };
      });

      await req.logAction({
        accion: 'Noticias consultadas',
        apartado: 'News',
        userId: req.user?.id,
        username: req.user?.username,
        valor: `news=${parsedNews.length}; types=${types.length}`,
        type: 'info'
      });

      return res.status(200).json({
        news: parsedNews,
        types
      });
    } catch (error) {
      return res.status(500).json({ message: 'Error interno del servidor' });
    }
  };

  getNewsById = async (req, res) => {
    const id = newsIdFrom(req.params.id);
    if (!id) return res.status(400).json({ message: 'ID de noticia inválido.' });
    try {
      const row = await models.news.findByPk(id);
      if (!row) return res.status(404).json({ message: 'Noticia no encontrada.' });
      const where = { targetType: 'news', targetId: id };
      const [likesCount, likedByCurrentUser] = await Promise.all([
        models.likes.count({ where }),
        models.likes.count({ where: { ...where, userId: req.user.id } }),
      ]);
      return res.json({ news: { ...newsResponse(row, req.user), likesCount, likedByCurrentUser: likedByCurrentUser > 0 } });
    } catch (error) {
      return replyError(res, error);
    }
  };

  getNewsTypes = async (req, res) => {
    try {
      const types = await models.catalog.findAll({
        where: { category: 'news_type', active: 'YES' },
        order: [['sortOrder', 'ASC'], ['name', 'ASC']]
      });

      await req.logAction({
        accion: 'Tipos de noticia consultados',
        apartado: 'News',
        userId: req.user?.id,
        username: req.user?.username,
        valor: `types=${types.length}`,
        type: 'info'
      });

      return res.status(200).json({ types });
    } catch (_error) {
      return res.status(500).json({ message: 'Error interno del servidor' });
    }
  };

  storeImage = async (file, newsId) => {
    const format = imageChecks[file.mimetype];
    if (!format || file.buffer.length < 12 || !format.valid(file.buffer)) {
      throw new NewsError(400, 'El contenido de la imagen no coincide con su formato.');
    }
    const base = process.env.R2_PUBLIC_URL?.replace(/\/+$/, '');
    const publicUrl = base && URL.parse(base);
    if (publicUrl?.protocol !== 'https:' || !process.env.R2_ENDPOINT || !process.env.R2_BUCKET
      || !process.env.R2_ACCESS_KEY || !process.env.R2_SECRET_KEY) {
      throw new NewsError(503, 'El almacenamiento de imágenes no está configurado.');
    }
    const folder = process.env.R2_FOLDER || 'tdt3';
    const key = `${folder}/news/${newsId}/news_${randomUUID()}.${format.extension}`;
    const url = `${base}/${key}`;
    if (url.length > 255) throw new NewsError(503, 'La URL del almacenamiento de imágenes es demasiado larga.');
    const client = this.s3();
    try {
      await client.send(new PutObjectCommand({
        Bucket: process.env.R2_BUCKET, Key: key, Body: file.buffer, ContentType: file.mimetype,
      }), { abortSignal: AbortSignal.timeout(12_000) });
    } catch (error) {
      await this.deleteNewsImage(url, newsId);
      console.warn('Error al subir portada a R2:', error.name);
      throw new NewsError(502, 'No se pudo subir la imagen. Intenta de nuevo.');
    } finally {
      client.destroy();
    }
    return url;
  };

  createNews = async (req, res) => {
    let uploaded;
    let newsId;
    let row;
    try {
      const fields = readFields(req.body);
      const image = req.body?.image ?? '';
      const url = typeof image === 'string' && image ? URL.parse(image) : null;
      if (image !== '' && (!url || image.length > 255 || !['http:', 'https:'].includes(url.protocol) || url.username || url.password)) {
        throw new NewsError(400, 'Usa una URL de imagen HTTP o HTTPS válida.');
      }
      row = await db.transaction(async transaction => {
        await requireNewsType(fields.type, transaction);
        const created = await models.news.create({
          ...fields, image: url?.href ?? null, Reporter: req.user.username, reporterId: req.user.id,
        }, { transaction });
        newsId = created.id;
        if (req.file) {
          uploaded = await this.storeImage(req.file, newsId);
          await created.update({ image: uploaded }, { transaction });
        }
        return created;
      });
    } catch (error) {
      if (uploaded) await this.deleteNewsImage(uploaded, newsId);
      return replyError(res, error);
    }

    await logNews(req, { accion: 'Noticia creada correctamente', valor: `newsId=${row.id}` });
    try {
      await db.transaction(async transaction => {
        const published = await models.news.findByPk(row.id, { transaction, lock: true });
        if (!published) return;
        await NotifyAll({ key: `NEWS_PUBLISHED:${row.id}`, type: 'NEWS', category: 'news', title: 'Nueva noticia publicada',
          message: published.title, priority: 'NORMAL', entityType: 'NEWS', entityId: row.id,
          actionTarget: `/news?open=${row.id}`, icon: 'Newspaper', metadata: { newsType: published.type } }, req, transaction);
      });
    } catch (error) {
      console.warn('No se pudo enviar la notificación de la noticia %s: %s', row.id, error.name);
    }
    return res.status(201).json({ message: 'Noticia creada correctamente.', news: newsResponse(row, req.user) });
  };

  updateNews = async (req, res) => {
    const newsId = newsIdFrom(req.params.id);
    if (!newsId) return res.status(400).json({ message: 'ID de noticia inválido.' });

    let uploaded;
    let result;
    try {
      result = await db.transaction(async transaction => {
        const current = await getLockedNews(newsId, transaction);
        if (!ownsNews(current, req.user)) throw new NewsError(403, 'Solo el autor puede editar esta noticia.');
        const fields = readFields(req.body, current);
        if (fields.type !== current.type) await requireNewsType(fields.type, transaction);
        const previous = current.image;
        if (req.file) uploaded = await this.storeImage(req.file, newsId);
        await current.update({
          ...fields, reporterId: req.user.id, Reporter: req.user.username,
          ...(uploaded ? { image: uploaded } : {}),
        }, { transaction });
        return { row: current, previous };
      });
    } catch (error) {
      if (uploaded) await this.deleteNewsImage(uploaded, newsId);
      return replyError(res, error);
    }
    if (uploaded) await this.deleteNewsImage(result.previous, newsId);
    await logNews(req, { accion: 'Noticia actualizada correctamente', valor: `newsId=${newsId}` });
    return res.json({ message: 'Noticia actualizada correctamente.', news: newsResponse(result.row, req.user) });
  };

  deleteNews = async (req, res) => {
    const newsId = newsIdFrom(req.params.id);
    if (!newsId) return res.status(400).json({ message: 'ID de noticia inválido.' });

    try {
      const row = await db.transaction(async transaction => {
        const current = await getLockedNews(newsId, transaction);
        const comments = await models.news_comments.findAll({ attributes: ['id'], where: { newsId }, transaction });
        if (comments.length) {
          await models.likes.destroy({
            where: { targetType: 'news_comment', targetId: { [Op.in]: comments.map(comment => comment.id) } }, transaction,
          });
          await models.news_comments.destroy({ where: { newsId }, transaction });
        }
        await models.likes.destroy({ where: { targetType: 'news', targetId: newsId }, transaction });
        await models.Notifications.update({ isActive: false }, {
          where: { entityType: 'NEWS', entityId: newsId }, transaction,
        });
        await current.destroy({ transaction });
        return current;
      });
      await this.deleteNewsImage(row.image, newsId);
      await logNews(req, { accion: 'Noticia eliminada correctamente', valor: `newsId=${newsId}` });
      return res.json({ message: 'Noticia eliminada correctamente.' });
    } catch (error) {
      return replyError(res, error);
    }
  };

  getNewsComments = async (req, res) => {
    try {
      const newsId = newsIdFrom(req.params.id);
      if (!newsId) {
        return res.status(400).json({ message: 'ID de noticia inválido.' });
      }

      const targetNews = await models.news.findByPk(newsId, { attributes: ['id'] });
      if (!targetNews) {
        return res.status(404).json({ message: 'Noticia no encontrada.' });
      }

      const currentUserId = Number(req.user?.id) || 0;

      const comments = await db.query(
        `
          SELECT
            nc.id,
            nc.comment,
            nc.createdAt,
            nc.updatedAt,
            u.id AS userId,
            u.username,
            (
              SELECT upi.img
              FROM user_profile_images upi
              WHERE upi.userId = u.id
              ORDER BY upi.id DESC
              LIMIT 1
            ) AS avatarUrl,
            (
              SELECT COUNT(*)
              FROM likes l
              WHERE l.target_type = 'news_comment' AND l.target_id = nc.id
            ) AS likesCount,
            (
              SELECT COUNT(*)
              FROM likes l
              WHERE l.target_type = 'news_comment' AND l.target_id = nc.id AND l.user_id = :currentUserId
            ) AS likedByCurrentUser
          FROM news_comments nc
          INNER JOIN Users u ON u.id = nc.user_id
          WHERE nc.news_id = :newsId
          ORDER BY nc.createdAt ASC, nc.id ASC
        `,
        {
          replacements: { newsId, currentUserId },
          type: db.QueryTypes.SELECT
        }
      );

      const parsed = comments.map((c) => ({
        ...c,
        likesCount: Number(c.likesCount || 0),
        likedByCurrentUser: Number(c.likedByCurrentUser) > 0,
      }));

      await req.logAction({
        accion: 'Comentarios de noticia consultados',
        apartado: 'News',
        userId: req.user?.id,
        username: req.user?.username,
        valor: `newsId=${newsId}; comments=${parsed.length}`,
        type: 'info'
      });

      return res.status(200).json({ comments: parsed });
    } catch (_error) {
      return res.status(500).json({ message: 'Error interno del servidor' });
    }
  };

  createNewsComment = async (req, res) => {
    const newsId = newsIdFrom(req.params.id);
    if (!newsId) return res.status(400).json({ message: 'ID de noticia inválido.' });
    const comment = typeof req.body?.comment === 'string' ? req.body.comment.trim() : '';
    if (!comment || comment.length > 1000) return res.status(400).json({ message: 'Escribe un comentario de 1 a 1000 caracteres.' });

    try {
      const userId = req.user.id;
      const avatar = await models.user_profile_images.findOne({
        attributes: ['img'], where: { userId }, order: [['id', 'DESC']],
      });
      const created = await db.transaction(async transaction => {
        await getLockedNews(newsId, transaction);
        return models.news_comments.create({ newsId, userId, comment }, { transaction });
      });
      await logNews(req, { accion: 'Comentario de noticia creado', valor: `newsId=${newsId}; commentId=${created.id}` });
      return res.status(201).json({
        message: 'Comentario publicado correctamente.',
        comment: {
          id: created.id, comment, createdAt: created.createdAt, updatedAt: created.updatedAt,
          userId, username: req.user.username, avatarUrl: avatar?.img ?? null, likesCount: 0, likedByCurrentUser: false,
        },
      });
    } catch (error) {
      return replyError(res, error);
    }
  };

  toggleNewsLike = (req, res) => this.toggleLike(req, res, 'news');

  toggleCommentLike = (req, res) => this.toggleLike(req, res, 'news_comment');

  async toggleLike(req, res, targetType) {
    const newsId = newsIdFrom(req.params.id);
    const onComment = targetType === 'news_comment';
    const targetId = onComment ? newsIdFrom(req.params.commentId) : newsId;
    if (!newsId || !targetId) return res.status(400).json({ message: 'ID inválido.' });

    try {
      const result = await db.transaction(async transaction => {
        await getLockedNews(newsId, transaction);
        if (onComment && !await models.news_comments.findOne({ where: { id: targetId, newsId }, transaction })) {
          throw new NewsError(404, 'Comentario no encontrado.');
        }
        const where = { targetType, targetId, userId: req.user.id };
        const like = await models.likes.findOne({ where, transaction });
        if (like) await like.destroy({ transaction });
        else await models.likes.create(where, { transaction });
        const likesCount = await models.likes.count({ where: { targetType, targetId }, transaction });
        return { liked: !like, likesCount };
      });
      return res.json(onComment ? { commentId: targetId, ...result } : { newsId, ...result });
    } catch (error) {
      return replyError(res, error);
    }
  }

}

const ctrlNews = new NewsController();
export { ctrlNews };


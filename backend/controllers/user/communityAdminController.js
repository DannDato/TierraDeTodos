import { randomUUID } from 'node:crypto';
import { models, db } from '../../models/index.js';
import handleError from '../../handlers/handleError.js';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { communityAssetUrl, communityAssetFolder, communityImageExtension, deleteCommunityAsset, isOwnedAsset } from '../../helpers/communityAssets.js';

const ALLOWED_FLAG_PATTERNS = new Set([
  'horizontal', 'vertical', 'diagonal', 'diagonal-reverse', 'cross', 'x', 'circle', 'quartered', 'solid'
]);
const HEX_COLOR_PATTERN = /^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/;

const normalizeBannerFields = (body = {}, current = {}) => ({
  flag_pattern: body.flag_pattern ?? body.flagPattern ?? current.flag_pattern ?? 'horizontal',
  text_color: body.text_color ?? body.textColor ?? current.text_color ?? '#f2dfbf',
  emblem_url: body.emblem_url ?? body.emblemUrl ?? current.emblem_url ?? null,
});

const validateBannerFields = ({ flag_pattern, text_color }) => {
  if (!ALLOWED_FLAG_PATTERNS.has(flag_pattern)) return 'Patrón de estandarte inválido.';
  if (!HEX_COLOR_PATTERN.test(text_color)) return 'Color de texto inválido (debe ser hexadecimal).';
  return null;
};

const getManagedCommunity = async (userId) => models.community.findOne({
  where: { lider: userId },
});

const getUserMembership = async (userId, transaction) => models.user_community.findOne({
  where: { userId },
  transaction,
});

class CommunityAdminController {
  async getManageRequests(req, res) {
    try {
      const userId = req.user.id;
      const community = await getManagedCommunity(userId);

      if (!community) {
        return res.status(404).json({ message: 'No tienes comunidad registrada.' });
      }

      const requests = await models.user_community_request.findAll({
        where: {
          communityId: community.id,
          status: 'PENDING'
        },
        include: [
          {
            model: models.Users,
            as: 'user',
            attributes: ['id', 'username']
          }
        ],
        order: [['requestedAt', 'ASC']]
      });

      const formattedRequests = requests.map((request) => ({
        id: request.id,
        userId: request.userId,
        communityId: request.communityId,
        status: request.status,
        requestedAt: request.requestedAt,
        reviewedAt: request.reviewedAt,
        username: request.user?.username || null,
      }));

      await req.logAction({
        accion: 'Solicitudes pendientes de comunidad consultadas',
        apartado: 'CommunityAdmin',
        userId: req.user?.id,
        username: req.user?.username,
        valor: `communityId=${community.id}; requests=${formattedRequests.length}`,
        type: 'info'
      });

      return res.status(200).json({ requests: formattedRequests });
    } catch (error) {
      handleError(res, req, error, 'Error al obtener las solicitudes pendientes de la comunidad');
    }
  }

  async approveRequest(req, res) {
    try {
      const reviewerId = req.user.id;
      const requestId = Number(req.params.requestId);
      if (!Number.isSafeInteger(requestId) || requestId < 1) return res.status(400).json({ message: 'ID de solicitud inválido.' });
      const community = await getManagedCommunity(reviewerId);

      if (!community) {
        return res.status(404).json({ message: 'No tienes comunidad registrada.' });
      }

      const request = await models.user_community_request.findOne({
        where: {
          id: requestId,
          communityId: community.id,
          status: 'PENDING'
        }
      });

      if (!request) {
        return res.status(404).json({ message: 'La solicitud no existe o ya fue procesada.' });
      }

      await db.transaction(async (transaction) => {
        await models.Users.findByPk(request.userId, { attributes: ['id'], transaction, lock: true });
        if (!await models.community.findByPk(community.id, { transaction, lock: true })) {
          throw new Error('La solicitud ya fue procesada o cancelada.');
        }
        const pending = await models.user_community_request.findOne({
          where: { id: request.id, communityId: community.id, status: 'PENDING' }, transaction, lock: true
        });
        if (!pending) throw new Error('La solicitud ya fue procesada o cancelada.');
        const userMembership = await getUserMembership(request.userId, transaction);
        if (userMembership && Number(userMembership.communityId) !== Number(community.id)) {
          throw new Error('El usuario ya pertenece a otra comunidad.');
        }

        const userLeadsAnotherCommunity = await models.community.findOne({
          where: { lider: request.userId },
          transaction,
        });

        if (userLeadsAnotherCommunity && Number(userLeadsAnotherCommunity.id) !== Number(community.id)) {
          throw new Error('No se puede aprobar la solicitud porque el usuario lidera otra comunidad.');
        }

        if (!userMembership) {
          await models.user_community.create(
            {
              userId: request.userId,
              communityId: community.id
            },
            { transaction }
          );
        }

        await pending.update({
          status: 'APPROVED',
          reviewedAt: new Date(),
          reviewedBy: reviewerId
        }, { transaction });
      });

      await req.logAction({
        accion: 'Solicitud de comunidad aprobada',
        apartado: 'CommunityAdmin',
        userId: reviewerId,
        username: req.user?.username,
        valor: `communityId=${community.id}; requestId=${request.id}; targetUserId=${request.userId}`,
        type: 'info'
      });

      return res.status(200).json({ message: 'Solicitud aprobada correctamente.' });
    } catch (error) {
      if (
        error?.message === 'La solicitud ya fue procesada o cancelada.'
        || error?.message === 'El usuario ya pertenece a otra comunidad.'
        || error?.message === 'No se puede aprobar la solicitud porque el usuario lidera otra comunidad.'
      ) {
        return res.status(409).json({ message: error.message });
      }
      handleError(res, req, error, 'Error al aprobar la solicitud de comunidad');
    }
  }

  async rejectRequest(req, res) {
    try {
      const reviewerId = req.user.id;
      const requestId = Number(req.params.requestId);
      if (!Number.isSafeInteger(requestId) || requestId < 1) return res.status(400).json({ message: 'ID de solicitud inválido.' });
      const community = await getManagedCommunity(reviewerId);

      if (!community) {
        return res.status(404).json({ message: 'No tienes comunidad registrada.' });
      }

      const [affected] = await models.user_community_request.update(
        { status: 'REJECTED', reviewedAt: new Date(), reviewedBy: reviewerId },
        { where: { id: requestId, communityId: community.id, status: 'PENDING' } }
      );
      if (!affected) return res.status(404).json({ message: 'La solicitud no existe o ya fue procesada.' });

      await req.logAction({
        accion: 'Solicitud de comunidad rechazada',
        apartado: 'CommunityAdmin',
        userId: reviewerId,
        username: req.user?.username,
        valor: `communityId=${community.id}; requestId=${requestId}`,
        type: 'info'
      });

      return res.status(200).json({ message: 'Solicitud rechazada correctamente.' });
    } catch (error) {
      handleError(res, req, error, 'Error al rechazar la solicitud de comunidad');
    }
  }

  async removeMember(req, res) {
    try {
      const leaderId = req.user.id;
      const memberId = Number(req.params.memberId);

      if (!Number.isSafeInteger(memberId) || memberId <= 0) {
        return res.status(400).json({ message: 'ID de miembro invÃ¡lido.' });
      }

      const community = await getManagedCommunity(leaderId);

      if (!community) {
        return res.status(404).json({ message: 'No tienes comunidad registrada.' });
      }

      if (memberId === community.lider) {
        return res.status(400).json({ message: 'No puedes sacar al lÃ­der de la comunidad.' });
      }

      const membership = await models.user_community.findOne({
        where: {
          userId: memberId,
          communityId: community.id
        }
      });

      if (!membership) {
        return res.status(404).json({ message: 'El usuario no pertenece a tu comunidad.' });
      }

      await membership.destroy();

      await req.logAction({
        accion: 'Miembro removido de comunidad',
        apartado: 'CommunityAdmin',
        userId: leaderId,
        username: req.user?.username,
        valor: `communityId=${community.id}; memberId=${memberId}`,
        type: 'info'
      });

      return res.status(200).json({ message: 'Miembro removido correctamente.' });
    } catch (error) {
      handleError(res, req, error, 'Error al sacar miembro de la comunidad');
    }
  }

  async create(req, res) {
    try {
      const userId = req.user.id;
      const { platform, streamerUsername, streamerLink, communityName, shortname, color, color2, description, logo_url } = req.body;
      const bannerFields = normalizeBannerFields(req.body);
      const removeEmblem = req.body.emblem_url === null || (!Object.hasOwn(req.body, "emblem_url") && req.body.emblemUrl === null);

      if (!communityName || typeof communityName !== 'string' || communityName.trim().length === 0 || communityName.length > 100) {
        return res.status(400).json({ message: 'Nombre de comunidad invÃ¡lido (mÃ¡ximo 100 caracteres).' });
      }
      if (!shortname || typeof shortname !== 'string' || shortname.trim().length === 0 || shortname.length > 50 || !/^[a-zA-Z0-9_-]+$/.test(shortname)) {
        return res.status(400).json({ message: 'Nombre corto invÃ¡lido (solo alfanumÃ©ricos, guiones y guiones bajos, mÃ¡ximo 50 caracteres).' });
      }
      if (!color || typeof color !== 'string' || !/^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/.test(color)) {
        return res.status(400).json({ message: 'Color primario invÃ¡lido (debe ser un valor hex como #FFFFFF).' });
      }
      if (!color2 || typeof color2 !== 'string' || !/^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/.test(color2)) {
        return res.status(400).json({ message: 'Color secundario invÃ¡lido (debe ser un valor hex como #222222).' });
      }
      if (description && (typeof description !== 'string' || description.length > 500)) {
        return res.status(400).json({ message: 'DescripciÃ³n demasiado larga (mÃ¡ximo 500 caracteres).' });
      }
      if (streamerLink != null && streamerLink !== '' && (typeof streamerLink !== 'string' || streamerLink.length > 255 || !URL.canParse(streamerLink) || !['http:', 'https:'].includes(new URL(streamerLink).protocol) || new URL(streamerLink).username || new URL(streamerLink).password)) {
        return res.status(400).json({ message: 'El enlace del streamer debe ser una URL HTTP o HTTPS válida.' });
      }
      const bannerValidation = validateBannerFields(bannerFields);
      if (bannerValidation) return res.status(400).json({ message: bannerValidation });

      const result = await db.transaction(async (transaction) => {
        await models.Users.findByPk(userId, { attributes: ['id'], transaction, lock: true });
        const existingMembership = await getUserMembership(userId, transaction);
        let community = await models.community.findOne({ where: { lider: userId }, transaction, lock: true });
        const created = !community;

        if (existingMembership && Number(existingMembership.communityId) !== Number(community?.id)) {
          return { status: 409, message: 'Ya perteneces a otra comunidad. Sal de ella antes de crear la tuya.' };
        }

        const requestedEmblem = bannerFields.emblem_url;
        if (requestedEmblem && requestedEmblem !== community?.emblem_url &&
            !isOwnedAsset(requestedEmblem, userId, 'leader_emblem') &&
            !(community && isOwnedAsset(requestedEmblem, community.id, 'emblem'))) {
          return { status: 400, message: 'El emblema debe provenir de una subida de tu cuenta.' };
        }

        const previousLogo = community?.logo_url;
        if (logo_url && logo_url !== previousLogo && !isOwnedAsset(logo_url, userId, 'logo')) {
          return { status: 400, message: 'El logo debe provenir de una subida de tu cuenta.' };
        }

        const streamer = await models.streamer.findOne({ where: { userID: userId }, transaction });
        const nextLogo = logo_url === null ? null : logo_url || previousLogo || null;
        const previousEmblem = community?.emblem_url;
        const nextEmblem = removeEmblem ? null : requestedEmblem || previousEmblem || null;
        const streamerImage = nextLogo || (logo_url === null && streamer?.image === previousLogo ? null : streamer?.image) || null;
        const streamerFields = { platform, username: streamerUsername, link: streamerLink, image: streamerImage };
        if (streamer) await streamer.update(streamerFields, { transaction });
        else await models.streamer.create({ userID: userId, ...streamerFields }, { transaction });

        const fields = {
          name: communityName.trim(), shortname, color, color2, description, logo_url: nextLogo,
          flag_pattern: bannerFields.flag_pattern, text_color: bannerFields.text_color,
          emblem_url: nextEmblem,
        };
        if (community) await community.update(fields, { transaction });
        else community = await models.community.create({ ...fields, lider: userId }, { transaction });
        if (!existingMembership) {
          await models.user_community.create({ userId, communityId: community.id }, { transaction });
          await models.user_community_request.destroy({ where: { userId, status: 'PENDING' }, transaction });
        }

        return {
          status: created ? 201 : 200,
          message: created ? 'Comunidad creada correctamente.' : 'Comunidad actualizada correctamente.',
          community,
          previousLogo: nextLogo !== previousLogo && isOwnedAsset(previousLogo, userId, 'logo') ? previousLogo : null,
          previousEmblem: nextEmblem !== previousEmblem && (
            isOwnedAsset(previousEmblem, userId, 'leader_emblem') || isOwnedAsset(previousEmblem, community.id, 'emblem')
          ) ? previousEmblem : null,
        };
      });

      if (!result.community) return res.status(result.status).json({ message: result.message });
      await Promise.all([
        deleteCommunityAsset(result.previousLogo, userId, 'logo'),
        deleteCommunityAsset(result.previousEmblem, userId, 'leader_emblem'),
        deleteCommunityAsset(result.previousEmblem, result.community.id, 'emblem'),
      ]);
      await req.logAction({
        accion: result.message,
        apartado: 'CommunityAdmin',
        userId,
        username: req.user?.username,
        valor: `communityId=${result.community.id}; shortname=${shortname}`,
        type: 'info'
      });
      return res.status(result.status).json({ message: result.message, community: result.community });
    } catch (error) {
      if (error.name === 'SequelizeUniqueConstraintError') {
        return res.status(409).json({ message: 'El nombre corto ya está en uso.' });
      }
      return handleError(res, req, error, 'Error al guardar comunidad');
    }
  }

  async uploadCommunityLogo(req, res) {
    try {
      if (!req.file) {
        return res.status(400).json({ message: 'No se subiÃ³ ningÃºn archivo.' });
      }

      const userId = req.user?.id || 'unknown';
      const extension = communityImageExtension(req.file);
      if (!extension) return res.status(400).json({ message: 'El contenido del archivo no coincide con el tipo de imagen.' });
      const key = `${communityAssetFolder(userId)}/logo_${randomUUID()}.${extension}`;

      const s3 = new S3Client({
        region: 'auto',
        endpoint: process.env.R2_ENDPOINT,
        credentials: {
          accessKeyId: process.env.R2_ACCESS_KEY,
          secretAccessKey: process.env.R2_SECRET_KEY,
        },
      });

      await s3.send(new PutObjectCommand({
        Bucket: process.env.R2_BUCKET,
        Key: key,
        Body: req.file.buffer,
        ContentType: req.file.mimetype,
      }));

      const url = communityAssetUrl(key);

      await req.logAction({
        accion: 'Logo de comunidad subido',
        apartado: 'CommunityAdmin',
        userId: req.user?.id,
        username: req.user?.username,
        valor: `key=${key}`,
        type: 'info'
      });

      return res.status(201).json({ url });
    } catch (error) {
      handleError(res, req, error, 'Error al subir logo de la comunidad');
    }
  }

  async uploadCommunityEmblem(req, res) {
    try {
      if (!req.file) {
        return res.status(400).json({ message: 'No se subió ningún emblema.' });
      }

      if (req.file.mimetype !== 'image/png' || !req.file.originalname.toLowerCase().endsWith('.png')) {
        return res.status(400).json({ message: 'El emblema debe ser un archivo PNG.' });
      }

      if (communityImageExtension(req.file) !== 'png') {
        return res.status(400).json({ message: 'El contenido del archivo no es un PNG válido.' });
      }

      const key = `${communityAssetFolder(req.user.id)}/leader_emblem_${randomUUID()}.png`;
      const s3 = new S3Client({
        region: 'auto',
        endpoint: process.env.R2_ENDPOINT,
        credentials: {
          accessKeyId: process.env.R2_ACCESS_KEY,
          secretAccessKey: process.env.R2_SECRET_KEY,
        },
      });

      await s3.send(new PutObjectCommand({
        Bucket: process.env.R2_BUCKET,
        Key: key,
        Body: req.file.buffer,
        ContentType: 'image/png',
        CacheControl: 'public, max-age=31536000, immutable',
      }));

      const url = communityAssetUrl(key);

      await req.logAction({
        accion: 'Emblema de comunidad subido',
        apartado: 'CommunityAdmin',
        userId: req.user.id,
        username: req.user?.username,
        valor: `key=${key}`,
        type: 'info'
      });

      return res.status(201).json({ url });
    } catch (error) {
      handleError(res, req, error, 'Error al subir emblema de la comunidad');
    }
  }
}

export const communityAdminController = new CommunityAdminController();

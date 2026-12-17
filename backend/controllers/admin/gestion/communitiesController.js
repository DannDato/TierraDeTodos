import { getAdminPermissionScope } from '../../../helpers/adminPermissionScope.js';
import { models, db } from '../../../models/index.js';
import handleError from '../../../handlers/handleError.js';
import { deleteCommunityAsset } from '../../../helpers/communityAssets.js';
import { applyRolePresetPermissions } from '../../../helpers/applyRolePresetPermissions.js';
import { notifyLauncherSession } from '../../../helpers/launcherSessions.js';
import { ctrlUsers } from '../users/usersController.js';
import { Op } from 'sequelize';

const normalizeText = (value) => String(value || '').trim();

class CommunitiesAdminController {
  getAll = async (req, res) => {
    try {
      const communities = await models.community.findAll({
        include: [
          {
            model: models.Users,
            as: 'leader',
            attributes: ['id', 'username'],
          },
        ],
        order: [['name', 'ASC']],
      });

      await req.logAction({
        accion: 'Comunidades de gestion consultadas',
        apartado: 'Gestion',
        userId: req.user?.id,
        username: req.user?.username,
        valor: `communities=${communities.length}`,
        type: 'info'
      });
      return res.status(200).json({
        communities: communities.map((c) => ({
          id: c.id,
          name: c.name,
          shortname: c.shortname,
          description: c.description,
          color: c.color,
          color2: c.color2,
          logo_url: c.logo_url,
          lider: c.lider,
          leaderUsername: c.leader?.username || null,
          createdAt: c.createdAt,
        })),
      });

    } catch (error) {
      return handleError(res, req, error, 'Error al cargar comunidades');
    }
  };

  update = async (req, res) => {
    try {
      const { id } = req.params;
      const communityId = Number(id);
      if (!Number.isInteger(communityId) || communityId <= 0) {
        return res.status(400).json({ message: 'ID de comunidad invÃ¡lido.' });
      }

      const community = await models.community.findByPk(communityId);
      if (!community) {
        return res.status(404).json({ message: 'Comunidad no encontrada.' });
      }

      const name = normalizeText(req.body?.name);
      const description = normalizeText(req.body?.description);
      const logo_url = normalizeText(req.body?.logo_url) || null;

      if (!name) {
        return res.status(400).json({ message: 'El nombre es obligatorio.' });
      }
      if (name.length > 100) {
        return res.status(400).json({ message: 'El nombre no puede superar 100 caracteres.' });
      }

      const logo = logo_url && URL.parse(logo_url);
      if (logo_url && (logo_url.length > 255 || !logo || !['https:', 'http:'].includes(logo.protocol) || logo.username || logo.password)) {
        return res.status(400).json({ message: 'La URL del logo debe ser un enlace HTTP o HTTPS válido.' });
      }
      if (description.length > 500) return res.status(400).json({ message: 'La descripción no puede superar 500 caracteres.' });

      const previousLogo = community.logo_url;
      await community.update({ name, description, logo_url });
      if (previousLogo !== logo_url) await deleteCommunityAsset(previousLogo, community.lider, 'logo');

      await req.logAction({
        accion: 'Comunidad actualizada desde gestion',
        apartado: 'Gestion',
        userId: req.user?.id,
        username: req.user?.username,
        valor: `communityId=${community.id}; name=${name}`,
        type: 'info'
      });

      return res.status(200).json({ message: 'Comunidad actualizada correctamente.' });
    } catch (error) {
      return handleError(res, req, error, 'Error al actualizar comunidad');
    }
  };

  removeLogo = async (req, res) => {
    try {
      const communityId = Number(req.params.id);
      if (!Number.isInteger(communityId) || communityId <= 0) {
        return res.status(400).json({ message: 'ID de comunidad invÃ¡lido.' });
      }

      const community = await models.community.findByPk(communityId);
      if (!community) return res.status(404).json({ message: 'Comunidad no encontrada.' });

      if (community.logo_url) {
        const previousLogo = community.logo_url;
        await community.update({ logo_url: null });
        await deleteCommunityAsset(previousLogo, community.lider, 'logo');
      }

      await req.logAction({
        accion: 'Logo de comunidad eliminado desde gestion',
        apartado: 'Gestion',
        userId: req.user?.id,
        username: req.user?.username,
        valor: `communityId=${community.id}`,
        type: 'info'
      });

      return res.status(200).json({ message: 'Logo eliminado correctamente.' });
    } catch (error) {
      return handleError(res, req, error, 'Error al eliminar logo');
    }
  };

  getMemberOptions = async (req, res) => {
    try {
      const [roles, statuses] = await Promise.all([ctrlUsers.getAssignableRoles(), ctrlUsers.getAssignableStatuses()]);
      await req.logAction({
        accion: 'Opciones de miembros de comunidad consultadas',
        apartado: 'Gestion',
        userId: req.user?.id,
        username: req.user?.username,
        valor: `roles=${roles.length}; statuses=${statuses.length}`,
        type: 'info'
      });
      return res.status(200).json({ roles, statuses });
    } catch (error) {
      return handleError(res, req, error, 'Error al cargar opciones de miembros');
    }
  };

  bulkAction = async (req, res) => {
    try {
      const communityId = Number(req.params.id);
      if (!Number.isInteger(communityId) || communityId <= 0) {
        return res.status(400).json({ message: 'ID de comunidad invÃ¡lido.' });
      }

      const community = await models.community.findByPk(communityId);
      if (!community) return res.status(404).json({ message: 'Comunidad no encontrada.' });

      const role = normalizeText(req.body?.role).toUpperCase();
      const status = normalizeText(req.body?.status).toUpperCase();
      if (!role && !status) return res.status(400).json({ message: 'Debes especificar un rol o estatus.' });

      const [roles, statuses] = await Promise.all([ctrlUsers.getAssignableRoles(), ctrlUsers.getAssignableStatuses()]);
      if (role && !roles.some(item => item.role === role)) return res.status(400).json({ message: 'El rol no se puede asignar.' });
      if (status && !statuses.some(item => item.status === status)) return res.status(400).json({ message: 'El estatus no se puede asignar.' });

      const { affected, statusChanges, denied } = await db.transaction(async (transaction) => {
        const memberships = await models.user_community.findAll({ where: { communityId }, attributes: ['userId'], transaction });
        const userIds = memberships.map(membership => membership.userId);
        if (!userIds.length) return { affected: 0, statusChanges: [] };
        const users = await models.Users.findAll({ where: { id: { [Op.in]: userIds } }, order: [['id', 'ASC']], transaction, lock: true });
        const statusChanges = [];
        let affected = 0;
        const scope = await getAdminPermissionScope(req.user, transaction);
        if (role && !await scope.canAssignRole(role)) return { denied: true };
        for (const user of users) {
          const roleChanged = role && user.role !== role;
          const statusChanged = status && user.account !== status;
          if ((!roleChanged && !statusChanged) || !await scope.canManageUser(user)) continue;
          if (roleChanged) {
            user.role = role;
            await applyRolePresetPermissions({ userId: user.id, role, transaction });
          }
          if (statusChanged) {
            await models.user_status_history.create({
              user: user.id, old_status: user.account, new_status: status,
              reason: 'Cambio masivo desde la gestión de comunidades', changed_by: req.user.id, created_at: new Date(),
            }, { transaction });
            user.account = status;
            statusChanges.push(user.id);
          }
          await user.save({ transaction });
          affected++;
        }
        return { affected, statusChanges };
      });
      if (denied) return res.status(403).json({ message: 'No puedes asignar este rol y sus permisos.' });
      for (const userId of statusChanges) notifyLauncherSession(userId);

      await req.logAction({
        accion: 'Accion masiva aplicada a comunidad',
        apartado: 'Gestion',
        userId: req.user?.id,
        username: req.user?.username,
        valor: `communityId=${communityId}; affected=${affected}; role=${role}; status=${status}`,
        type: 'info'
      });

      return res.status(200).json({
        message: affected ? `Cambios aplicados a ${affected} miembro(s).` : 'No hubo cambios para aplicar.',
        affected,
      });
    } catch (error) {
      return handleError(res, req, error, 'Error al aplicar acciÃ³n masiva');
    }
  };

  deleteCommunity = async (req, res) => {
    try {
      const { id } = req.params;
      const communityId = Number(id);
      if (!Number.isInteger(communityId) || communityId <= 0) {
        return res.status(400).json({ message: 'ID de comunidad invÃ¡lido.' });
      }

      const community = await db.transaction(async (transaction) => {
        const item = await models.community.findByPk(communityId, { transaction, lock: true });
        if (!item) return null;
        await models.user_community_request.update(
          { status: 'REJECTED', reviewedAt: new Date() },
          { where: { communityId, status: 'PENDING' }, transaction }
        );
        await models.user_community.destroy({ where: { communityId }, transaction });
        await item.destroy({ transaction });
        return item;
      });
      if (!community) return res.status(404).json({ message: 'Comunidad no encontrada.' });
      await Promise.all([
        deleteCommunityAsset(community.logo_url, community.lider, 'logo'),
        deleteCommunityAsset(community.emblem_url, community.lider, 'leader_emblem'),
        deleteCommunityAsset(community.emblem_url, community.id, 'emblem'),
      ]);

      await req.logAction({
        accion: 'Comunidad eliminada desde gestion',
        apartado: 'Gestion',
        userId: req.user?.id,
        username: req.user?.username,
        valor: `communityId=${communityId}; name=${community.name}`,
        type: 'info'
      });

      return res.status(200).json({ message: 'Comunidad eliminada correctamente.' });
    } catch (error) {
      return handleError(res, req, error, 'Error al eliminar comunidad');
    }
  };
}

export default new CommunitiesAdminController();


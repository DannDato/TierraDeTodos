import { canManageRole, getActiveRolePermissionKeys, getAdminPermissionScope } from '../../../helpers/adminPermissionScope.js';
import { notifyLauncherSession } from '../../../helpers/launcherSessions.js';
import { db, models } from '../../../models/index.js';
import handleError from '../../../handlers/handleError.js';
import { applyRolePresetPermissions } from '../../../helpers/applyRolePresetPermissions.js';

const reservedRoleNames = new Set(['SUPER-ADMIN', 'ADMIN', 'USER', 'MOD', 'MODERATOR', 'POLICE', 'STREAMER', 'VIP', 'PERIODISTA']);

class RolesController {
  getRoles = async (req, res) => {
    try {
      const [roles] = await db.query(`
        SELECT id, role, detail, color, complementary, enfasis, extra, asignable, active,
        (SELECT COUNT(id) FROM users WHERE role=Roles.role) AS users,
        (SELECT COUNT(permissionKey) FROM preset_permissions WHERE role=Roles.role) AS permissions
        FROM Roles
      `);
      return res.json(roles);
    } catch (error) {
      handleError(res, req, error, 'Error al listar roles');
    }
  };

  createRole = async (req, res) => {
    const transaction = await db.transaction();

    try {
      const {
        role,
        detail,
        color,
        complementary,
        enfasis,
        extra,
        asignable = 'YES',
        active = 'YES'
      } = req.body || {};
      const normalizedRole = String(role || '').trim().toUpperCase();

      if (!normalizedRole || !detail || !String(detail).trim()) {
        await transaction.rollback();
        return res.status(400).json({ message: 'Role y detail son obligatorios' });
      }

      if (!/^[A-Z0-9_-]+$/.test(normalizedRole)) {
        await transaction.rollback();
        return res.status(400).json({ message: 'El role solo permite A-Z, 0-9, _ y -' });
      }

      if (!['YES', 'NO'].includes(asignable) || !['YES', 'NO'].includes(active)) {
        await transaction.rollback();
        return res.status(400).json({ message: 'Valores inválidos para asignable o active' });
      }

      if (req.user.account !== 'ACTIVE' || reservedRoleNames.has(normalizedRole)) {
        await transaction.rollback();
        return res.status(403).json({ message: 'No puedes crear un rol reservado.' });
      }

      const existing = await models.Roles.findOne({ where: { role: normalizedRole }, transaction });
      if (existing) {
        await transaction.rollback();
        return res.status(409).json({ message: 'Ya existe un role con ese nombre' });
      }

      if (await models.Users.count({ where: { role: normalizedRole }, transaction }) ||
          await models.PresetPermissions.count({ where: { role: normalizedRole }, transaction })) {
        await transaction.rollback();
        return res.status(409).json({ message: 'Hay usuarios o permisos asociados a ese nombre de rol. Revisa los datos existentes antes de recrearlo.' });
      }
      const newRole = await models.Roles.create(
        {
          role: normalizedRole,
          detail: String(detail).trim(),
          color: color || '#29d096',
          complementary: complementary || '#6b7280',
          enfasis: enfasis || '#111827',
          extra: extra || '#f5f5f5',
          asignable,
          active
        },
        { transaction }
      );

      await transaction.commit();

      await req.logAction({
        accion: 'Role creado',
        apartado: 'Gestion',
        userId: req.user?.id,
        username: req.user?.username,
        valor: `role=${newRole.role}`,
        type: 'info'
      });

      return res.status(201).json({
        id: newRole.id,
        role: newRole.role,
        detail: newRole.detail,
        color: newRole.color,
        complementary: newRole.complementary,
        enfasis: newRole.enfasis,
        extra: newRole.extra,
        asignable: newRole.asignable,
        active: newRole.active,
        users: 0,
        permissions: 0
      });
    } catch (error) {
      handleError(res, req, error, 'Error al crear role', transaction);
    }
  };

  updateRole = async (req, res) => {
    const transaction = await db.transaction();

    try {
      const roleId = Number(req.params.id);
      const { role, detail, color, complementary, enfasis, extra, asignable, active } = req.body || {};

      if (!roleId) {
        await transaction.rollback();
        return res.status(400).json({ message: 'ID de role inválido' });
      }

      const roleRecord = await models.Roles.findByPk(roleId, { transaction, lock: true });
      if (!roleRecord) {
        await transaction.rollback();
        return res.status(404).json({ message: 'Role no encontrado' });
      }

      const scope = await getAdminPermissionScope(req.user, transaction);
      if (req.user.account !== 'ACTIVE' || !await scope.canManageRole(roleRecord.role)) {
        await transaction.rollback();
        return res.status(403).json({ message: 'No puedes modificar este rol protegido.' });
      }

      const nextRole = String(role || roleRecord.role).trim().toUpperCase();
      if (!nextRole || !/^[A-Z0-9_-]+$/.test(nextRole)) {
        await transaction.rollback();
        return res.status(400).json({ message: 'El role solo permite A-Z, 0-9, _ y -' });
      }

      if (asignable && !['YES', 'NO'].includes(asignable)) {
        await transaction.rollback();
        return res.status(400).json({ message: 'Valor inválido para asignable' });
      }

      if (active && !['YES', 'NO'].includes(active)) {
        await transaction.rollback();
        return res.status(400).json({ message: 'Valor inválido para active' });
      }

      const oldRoleName = roleRecord.role;
      const roleChanged = oldRoleName !== nextRole;
      if (roleChanged && (reservedRoleNames.has(oldRoleName) || reservedRoleNames.has(nextRole))) {
        await transaction.rollback();
        return res.status(403).json({ message: 'No puedes renombrar roles reservados del sistema.' });
      }
      const changesAccess = roleChanged || (active !== undefined && active !== roleRecord.active)
        || (asignable !== undefined && asignable !== roleRecord.asignable);
      const affectedUsers = changesAccess ? await models.Users.findAll({
        where: { role: oldRoleName }, attributes: ['id', 'role'], transaction, lock: true,
      }) : [];
      for (const user of affectedUsers) {
        if (!await scope.canManageUser(user)) {
          await transaction.rollback();
          return res.status(403).json({ message: 'Hay cuentas en este rol que están fuera de tu alcance.' });
        }
      }

      if (roleChanged) {
        if (await models.PresetPermissions.count({ where: { role: nextRole }, transaction }) || await models.Users.count({ where: { role: nextRole }, transaction })) {
          await transaction.rollback();
          return res.status(409).json({ message: 'El nombre de destino tiene permisos o usuarios asociados.' });
        }
        const duplicated = await models.Roles.findOne({ where: { role: nextRole }, transaction });
        if (duplicated) {
          await transaction.rollback();
          return res.status(409).json({ message: 'Ya existe un role con ese nombre' });
        }
      }

      roleRecord.role = nextRole;
      roleRecord.detail = String(detail ?? roleRecord.detail).trim();
      roleRecord.color = color || roleRecord.color;
      roleRecord.complementary = complementary || roleRecord.complementary;
      roleRecord.enfasis = enfasis || roleRecord.enfasis;
      roleRecord.extra = extra || roleRecord.extra;
      roleRecord.asignable = asignable || roleRecord.asignable;
      roleRecord.active = active || roleRecord.active;
      await roleRecord.save({ transaction });

      if (roleChanged) {
        await models.Users.update(
          { role: nextRole },
          { where: { role: oldRoleName }, transaction }
        );
        await models.PresetPermissions.update({ role: nextRole }, { where: { role: oldRoleName }, transaction });
      }

      await transaction.commit();
      for (const user of affectedUsers) notifyLauncherSession(user.id);

      await req.logAction({
        accion: 'Role actualizado',
        apartado: 'Gestion',
        userId: req.user?.id,
        username: req.user?.username,
        valor: `id=${roleId}; oldRole=${oldRoleName}; newRole=${nextRole}`,
        type: 'info'
      });

      return res.status(200).json({
        id: roleRecord.id,
        role: roleRecord.role,
        detail: roleRecord.detail,
        color: roleRecord.color,
        complementary: roleRecord.complementary,
        enfasis: roleRecord.enfasis,
        extra: roleRecord.extra,
        asignable: roleRecord.asignable,
        active: roleRecord.active
      });
    } catch (error) {
      handleError(res, req, error, 'Error al actualizar role', transaction);
    }
  };

  deleteRole = async (req, res) => {
    const transaction = await db.transaction();

    try {
      const roleId = Number(req.params.id);
      if (!roleId) {
        await transaction.rollback();
        return res.status(400).json({ message: 'ID de role inválido' });
      }

      const roleRecord = await models.Roles.findByPk(roleId, { transaction, lock: true });
      if (!roleRecord) {
        await transaction.rollback();
        return res.status(404).json({ message: 'Role no encontrado' });
      }

      const scope = await getAdminPermissionScope(req.user, transaction);
      if (req.user.account !== 'ACTIVE' || !await scope.canManageRole(roleRecord.role)) {
        await transaction.rollback();
        return res.status(403).json({ message: 'No puedes modificar este rol protegido.' });
      }

      if (reservedRoleNames.has(roleRecord.role)) {
        await transaction.rollback();
        return res.status(400).json({ message: 'No se puede eliminar un rol reservado del sistema' });
      }

      const usersUsingRole = await models.Users.count({ where: { role: roleRecord.role }, transaction });
      if (usersUsingRole > 0) {
        await transaction.rollback();
        return res.status(400).json({ message: 'No se puede eliminar: hay usuarios usando este role' });
      }

      await models.PresetPermissions.destroy({ where: { role: roleRecord.role }, transaction });
      await roleRecord.destroy({ transaction });
      await transaction.commit();

      await req.logAction({
        accion: 'Role eliminado',
        apartado: 'Gestion',
        userId: req.user?.id,
        username: req.user?.username,
        valor: `id=${roleId}; role=${roleRecord.role}`,
        type: 'info'
      });

      return res.status(200).json({ message: 'Role eliminado correctamente' });
    } catch (error) {
      handleError(res, req, error, 'Error al eliminar role', transaction);
    }
  };

  getRolePermissions = async (req, res) => {
    try {
      const roleId = Number(req.params.id);
      if (!roleId) {
        return res.status(400).json({ message: 'ID de role inválido' });
      }

      const roleRecord = await models.Roles.findByPk(roleId, {
        attributes: ['id', 'role', 'detail', 'color', 'complementary', 'enfasis', 'extra', 'asignable', 'active']
      });

      if (!roleRecord) {
        return res.status(404).json({ message: 'Role no encontrado' });
      }

      const availablePermissions = await models.Permissions.findAll({
        attributes: ['id', 'key', 'name', 'description', 'active'],
        where: { active: true },
        order: [['key', 'asc']]
      });

      const presetRows = await models.PresetPermissions.findAll({
        attributes: ['permissionKey'],
        where: { role: roleRecord.role, active: true }
      });

      const permissionKeys = [...new Set(presetRows.map((row) => row.permissionKey))];

      return res.status(200).json({
        role: roleRecord,
        availablePermissions,
        permissionKeys
      });
    } catch (error) {
      handleError(res, req, error, 'Error al obtener permisos del role');
    }
  };

  updateRolePermissions = async (req, res) => {
    const transaction = await db.transaction();

    try {
      const roleId = Number(req.params.id);
      const rawPermissionKeys = req.body?.permissionKeys;
      if (!Array.isArray(rawPermissionKeys) || rawPermissionKeys.some(key => typeof key !== 'string' || !key.trim())) {
        await transaction.rollback();
        return res.status(400).json({ message: 'permissionKeys debe contener claves de permisos válidas.' });
      }

      if (!roleId) {
        await transaction.rollback();
        return res.status(400).json({ message: 'ID de role inválido' });
      }

      const roleRecord = await models.Roles.findByPk(roleId, { transaction, lock: true });
      if (!roleRecord) {
        await transaction.rollback();
        return res.status(404).json({ message: 'Role no encontrado' });
      }

      const permissionKeys = [...new Set(rawPermissionKeys
        .map((key) => key.trim())
        .filter(Boolean))];

      const foundPermissions = await models.Permissions.findAll({
        attributes: ['key'],
        where: { key: permissionKeys, active: true },
        transaction
      });

      const foundPermissionKeys = new Set(foundPermissions.map((permission) => permission.key));
      const invalidPermissionKeys = permissionKeys.filter((key) => !foundPermissionKeys.has(key));

      if (invalidPermissionKeys.length > 0) {
        await transaction.rollback();
        return res.status(400).json({
          message: `Permisos inválidos o inactivos: ${invalidPermissionKeys.join(', ')}`
        });
      }

      const scope = await getAdminPermissionScope(req.user, transaction);
      if (req.user.account !== 'ACTIVE' || !canManageRole(req.user, roleRecord.role) || roleRecord.role === req.user.role ||
          !scope.canDelegate(permissionKeys) || !scope.canDelegate(await getActiveRolePermissionKeys(roleRecord.role, transaction))) {
        await transaction.rollback();
        return res.status(403).json({ message: 'No puedes modificar el preset de este rol o delegar esos permisos.' });
      }

      const users = await models.Users.findAll({ where: { role: roleRecord.role }, attributes: ['id', 'role'], transaction });
      for (const user of users) {
        if (!await scope.canManageUser(user)) {
          await transaction.rollback();
          return res.status(403).json({ message: 'Hay cuentas en este rol que están fuera de tu alcance.' });
        }
      }

      await models.PresetPermissions.destroy({
        where: { role: roleRecord.role },
        transaction
      });

      if (permissionKeys.length > 0) {
        await models.PresetPermissions.bulkCreate(
          permissionKeys.map((permissionKey) => ({
            role: roleRecord.role,
            permissionKey,
            active: true
          })),
          { transaction }
        );
      }

      for (const user of users) {
        await applyRolePresetPermissions({
          userId: user.id,
          role: roleRecord.role,
          transaction
        });
      }

      await transaction.commit();
      for (const user of users) notifyLauncherSession(user.id);

      await req.logAction({
        accion: 'Permisos preset del role actualizados',
        apartado: 'Gestion',
        userId: req.user?.id,
        username: req.user?.username,
        valor: `roleId=${roleId}; role=${roleRecord.role}; permissions=${permissionKeys.join(',')}`,
        type: 'info'
      });

      return res.status(200).json({
        message: 'Permisos del role actualizados correctamente',
        permissionKeys,
        affectedUsers: users.length
      });
    } catch (error) {
      handleError(res, req, error, 'Error al actualizar permisos del role', transaction.finished ? undefined : transaction);
    }
  };
}

const ctrlRoles = new RolesController();
export { ctrlRoles };


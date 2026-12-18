import { models } from '../models/index.js';

export const isSuperAdmin = (user) => user?.role === 'SUPER-ADMIN';

export function canManageRole(actor, role) {
  return role !== 'SUPER-ADMIN' && (role !== 'ADMIN' || isSuperAdmin(actor));
}

export async function getActiveUserPermissionKeys(userId, transaction) {
  const rows = await models.UserPermissions.findAll({
    where: { userId }, attributes: ['permission'], transaction,
    include: [{ model: models.Permissions, as: 'permissionRef', attributes: [], where: { active: true } }],
  });
  return rows.map(row => row.permission);
}

export async function getActiveRolePermissionKeys(role, transaction) {
  const rows = await models.PresetPermissions.findAll({
    where: { role, active: true }, attributes: ['permissionKey'], transaction,
    include: [{ model: models.Permissions, as: 'permissionRef', attributes: [], where: { active: true } }],
  });
  return rows.map(row => row.permissionKey);
}

export async function getAdminPermissionScope(actor, transaction) {
  const permissions = new Set(await getActiveUserPermissionKeys(actor.id, transaction));
  const covers = (keys) => isSuperAdmin(actor) || keys.every(key => permissions.has(key));

  return {
    async canManageRole(role) {
      return canManageRole(actor, role) && covers(await getActiveRolePermissionKeys(role, transaction));
    },
    async canManageUser(target) {
      return Number(target.id) !== Number(actor.id) && canManageRole(actor, target.role) &&
        covers(await getActiveUserPermissionKeys(target.id, transaction));
    },
    async canAssignRole(role) {
      return permissions.has('permissions.edit') && canManageRole(actor, role) &&
        covers(await getActiveRolePermissionKeys(role, transaction));
    },
    canDelegate(keys) {
      return permissions.has('permissions.edit') && covers(keys);
    },
  };
}

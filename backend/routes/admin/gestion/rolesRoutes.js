import { requireAdminAccess } from '../../../middlewares/adminAccess.js';
import express from "express";

import { ctrlRoles } from "../../../controllers/admin/gestion/rolesController.js";
import { verifyToken } from "../../../middlewares/verifyToken.js";
import { checkPermissions } from "../../../middlewares/checkPermissions.js";

const router = express.Router();
const requireManagementAccess = requireAdminAccess('gestion');

router.get('/roles', verifyToken, requireManagementAccess, checkPermissions(['roles.view']), ctrlRoles.getRoles);
router.post('/roles', verifyToken, requireManagementAccess, checkPermissions(['roles.gest']), ctrlRoles.createRole);
router.put('/roles/:id', verifyToken, requireManagementAccess, checkPermissions(['roles.edit']), ctrlRoles.updateRole);
router.delete('/roles/:id', verifyToken, requireManagementAccess, checkPermissions(['roles.remove']), ctrlRoles.deleteRole);
router.get('/roles/:id/permissions', verifyToken, requireManagementAccess, checkPermissions(['roles.view']), ctrlRoles.getRolePermissions);
router.patch('/roles/:id/permissions', verifyToken, requireManagementAccess, checkPermissions(['roles.edit']), checkPermissions(['permissions.edit']), ctrlRoles.updateRolePermissions);

export default router;


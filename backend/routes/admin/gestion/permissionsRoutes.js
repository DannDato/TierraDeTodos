import { requireAdminAccess } from '../../../middlewares/adminAccess.js';
import express from "express";

import { ctrlPermissions } from "../../../controllers/admin/gestion/permissionsController.js";
import { verifyToken } from "../../../middlewares/verifyToken.js";
import { checkPermissions } from "../../../middlewares/checkPermissions.js";

const router = express.Router();
const requireManagementAccess = requireAdminAccess('gestion');

router.get('/permissions', verifyToken, requireManagementAccess, checkPermissions(['permissions.view']), ctrlPermissions.getPermissions);
router.post('/permissions', verifyToken, requireManagementAccess, checkPermissions(['permissions.gest']), ctrlPermissions.createPermission);
router.put('/permissions/:id', verifyToken, requireManagementAccess, checkPermissions(['permissions.edit']), ctrlPermissions.updatePermission);
router.delete('/permissions/:id', verifyToken, requireManagementAccess, checkPermissions(['permissions.remove']), ctrlPermissions.deletePermission);

export default router;


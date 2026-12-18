import { requireAdminAccess } from '../../../middlewares/adminAccess.js';
import express from 'express';

import { ctrlCommandsAdmin } from '../../../controllers/admin/gestion/commandsController.js';
import { verifyToken } from '../../../middlewares/verifyToken.js';
import { checkPermissions } from '../../../middlewares/checkPermissions.js';

const router = express.Router();
const requireManagementAccess = requireAdminAccess('gestion');

router.get('/commands', verifyToken, requireManagementAccess, checkPermissions(['commands.view']), ctrlCommandsAdmin.getAll);
router.get('/commands/permissions', verifyToken, requireManagementAccess, checkPermissions(['commands.view']), ctrlCommandsAdmin.getPermissionOptions);
router.post('/commands', verifyToken, requireManagementAccess, checkPermissions(['commands.gest']), ctrlCommandsAdmin.create);
router.put('/commands/:id', verifyToken, requireManagementAccess, checkPermissions(['commands.edit']), ctrlCommandsAdmin.update);

export default router;


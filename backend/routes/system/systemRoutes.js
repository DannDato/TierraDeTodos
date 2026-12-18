import { requireAdminAccess } from '../../middlewares/adminAccess.js';
import express from "express";

import { ctrlSystem } from "../../controllers/system/systemController.js";
import { verifyToken } from "../../middlewares/verifyToken.js";
import { checkPermissions } from "../../middlewares/checkPermissions.js";

const router = express.Router();
const requireManagementAccess = requireAdminAccess('gestion');

router.get('/public-settings', ctrlSystem.getPublicSettings);
router.get('/public-information', ctrlSystem.getPublicSettings);
router.get('/public-streamers', ctrlSystem.getPublicStreamers);
router.get('/settings', verifyToken, requireManagementAccess, checkPermissions(['system.view']), checkPermissions(['system_information.view']), ctrlSystem.getSettings);
router.patch('/settings', verifyToken, requireManagementAccess, checkPermissions(['system.edit']), checkPermissions(['system_information.gest']), ctrlSystem.updateSettings);
router.get('/health', verifyToken, requireManagementAccess, checkPermissions(['system.view']), ctrlSystem.getHealth);

export default router;


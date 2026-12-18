import { requireAdminAccess } from '../../../middlewares/adminAccess.js';
import express from "express";

import { ctrlSessions } from "../../../controllers/admin/gestion/sessionsController.js";
import { verifyToken } from "../../../middlewares/verifyToken.js";
import { checkPermissions } from "../../../middlewares/checkPermissions.js";

const router = express.Router();
const requireManagementAccess = requireAdminAccess('gestion');

router.get('/sessions', verifyToken, requireManagementAccess, checkPermissions(['sessions.view']), ctrlSessions.getGlobalSessions);
router.patch('/sessions/:id/revoke', verifyToken, requireManagementAccess, checkPermissions(['sessions.edit']), ctrlSessions.revokeSession);

export default router;


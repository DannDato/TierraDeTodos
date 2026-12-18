import { requireAdminAccess } from '../../../middlewares/adminAccess.js';
import express from "express";

import { ctrlStatus } from "../../../controllers/admin/gestion/statusController.js";
import { verifyToken } from "../../../middlewares/verifyToken.js";
import { checkPermissions } from "../../../middlewares/checkPermissions.js";

const router = express.Router();
const requireManagementAccess = requireAdminAccess('gestion');

router.get('/statuses', verifyToken, requireManagementAccess, checkPermissions(['statuses.view']), ctrlStatus.getStatuses);
router.post('/statuses', verifyToken, requireManagementAccess, checkPermissions(['statuses.gest']), ctrlStatus.createStatus);
router.put('/statuses/:id', verifyToken, requireManagementAccess, checkPermissions(['statuses.edit']), ctrlStatus.updateStatus);
router.delete('/statuses/:id', verifyToken, requireManagementAccess, checkPermissions(['statuses.remove']), ctrlStatus.deleteStatus);

export default router;


import { requireAdminAccess } from '../../../middlewares/adminAccess.js';
import { withGameStorageWrite } from '../../../controllers/admin/gestion/gameStorageController.js';
import express from 'express';
import { signLauncherUpload, publishLauncherRelease, listLauncherReleases, deleteOldLauncherRelease } from '../../../controllers/admin/gestion/launcherReleasesController.js';
import { verifyToken } from '../../../middlewares/verifyToken.js';
import { checkPermissions } from '../../../middlewares/checkPermissions.js';

const router = express.Router();
const requireManagementAccess = requireAdminAccess('gestion');
const manage = checkPermissions(['system_information.gest']);

router.post('/launcher/releases/upload', verifyToken, requireManagementAccess, manage, withGameStorageWrite(signLauncherUpload));
router.post('/launcher/releases', verifyToken, requireManagementAccess, manage, withGameStorageWrite(publishLauncherRelease));
router.get('/launcher/releases', verifyToken, requireManagementAccess, manage, listLauncherReleases);
router.delete('/launcher/releases/:id', verifyToken, requireManagementAccess, manage, withGameStorageWrite(deleteOldLauncherRelease));

export default router;

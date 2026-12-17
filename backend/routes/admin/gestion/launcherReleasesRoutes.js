import express from 'express';
import { signLauncherUpload, publishLauncherRelease } from '../../../controllers/admin/gestion/launcherReleasesController.js';
import { verifyToken } from '../../../middlewares/verifyToken.js';
import { checkPermissions } from '../../../middlewares/checkPermissions.js';

const router = express.Router();
const manage = checkPermissions(['system_information.gest']);

router.post('/launcher/releases/upload', verifyToken, manage, signLauncherUpload);
router.post('/launcher/releases', verifyToken, manage, publishLauncherRelease);

export default router;

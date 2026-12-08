import express from 'express';
import { verifyToken } from '../../../middlewares/verifyToken.js';
import { checkPermissions } from '../../../middlewares/checkPermissions.js';
import { listReleases, createRelease, setReleasePublication, deleteRelease } from '../../../controllers/admin/gestion/gameVersionsController.js';

const router = express.Router();
const manage = checkPermissions(['system_information.gest']);

router.get('/game-versions', verifyToken, manage, listReleases);
router.post('/game-versions', verifyToken, manage, createRelease);
router.patch('/game-versions/:id', verifyToken, manage, setReleasePublication);

router.delete('/game-versions/:id', verifyToken, manage, deleteRelease);

export default router;

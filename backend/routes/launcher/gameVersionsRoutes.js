import express from 'express';
import { getGameVersion, getPublishedBackground } from '../../controllers/launcher/gameVersionsController.js';
import { verifyToken } from '../../middlewares/verifyToken.js';

const router = express.Router();

router.get('/game-versions/background', getPublishedBackground);
router.get('/game-versions/:profile/manifest', verifyToken, getGameVersion);

export default router;

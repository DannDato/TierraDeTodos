import express from 'express';
import { latestLauncherRelease } from '../../controllers/launcher/launcherReleasesController.js';

const router = express.Router();
router.get('/releases/latest', latestLauncherRelease);

export default router;

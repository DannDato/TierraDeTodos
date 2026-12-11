import express from 'express';
import multer from 'multer';
import { tmpdir } from 'node:os';
import { listGamePublication, publishGameManifest } from '../../../controllers/admin/gestion/gamePublicationsController.js';
import { verifyToken } from '../../../middlewares/verifyToken.js';
import { checkPermissions } from '../../../middlewares/checkPermissions.js';
import { listReleases, createRelease, setReleasePublication, deleteRelease, listReleaseAssets, signModpackUpload, signForgeUpload, uploadReleaseBackground, backgroundUploadLimit } from '../../../controllers/admin/gestion/gameVersionsController.js';

const router = express.Router();
const manage = checkPermissions(['system_information.gest']);

const uploadBackground = multer({
  dest: tmpdir(), limits: { fileSize: backgroundUploadLimit + 1, files: 1, fields: 0 },
}).single('file');

function receiveBackground(req, res, next) {
  uploadBackground(req, res, error => {
    if (!error) return next();
    if (error.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ message: 'El fondo supera el límite de 8 MiB.' });
    }
    return res.status(400).json({ message: 'No se pudo recibir el fondo.' });
  });
}

router.get('/game-versions/publication', verifyToken, manage, listGamePublication);
router.post('/game-versions/publication', verifyToken, manage, publishGameManifest);
router.get('/game-versions/assets', verifyToken, manage, listReleaseAssets);
router.post('/game-versions/assets/background', verifyToken, manage, receiveBackground, uploadReleaseBackground);
router.post('/game-versions/assets/forge', verifyToken, manage, signForgeUpload);
router.post('/game-versions/assets/:profile/zip', verifyToken, manage, signModpackUpload);
router.get('/game-versions', verifyToken, manage, listReleases);
router.post('/game-versions', verifyToken, manage, createRelease);
router.patch('/game-versions/:id', verifyToken, manage, setReleasePublication);

router.delete('/game-versions/:id', verifyToken, manage, deleteRelease);

export default router;

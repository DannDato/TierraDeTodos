import { requireAdminAccess, requireStorageResetAccess } from '../../../middlewares/adminAccess.js';
import { previewGameStorageReset, resetGameStorage, withGameStorageWrite } from '../../../controllers/admin/gestion/gameStorageController.js';
import express from 'express';
import multer from 'multer';
import { tmpdir } from 'node:os';
import { listGamePublication, publishGameManifest, deleteOldGamePublication } from '../../../controllers/admin/gestion/gamePublicationsController.js';
import { verifyToken } from '../../../middlewares/verifyToken.js';
import { checkPermissions } from '../../../middlewares/checkPermissions.js';
import { listReleases, createRelease, setReleasePublication, deleteRelease, listReleaseAssets, signModpackUpload, signForgeUpload, signFancyMenuUpload, uploadReleaseBackground, backgroundUploadLimit } from '../../../controllers/admin/gestion/gameVersionsController.js';

const router = express.Router();
const requireManagementAccess = requireAdminAccess('gestion');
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

router.post('/game-versions/storage-reset/preview', verifyToken, requireManagementAccess, requireStorageResetAccess, manage, previewGameStorageReset);
router.post('/game-versions/storage-reset', verifyToken, requireManagementAccess, requireStorageResetAccess, manage, resetGameStorage);
router.get('/game-versions/publication', verifyToken, requireManagementAccess, manage, listGamePublication);
router.post('/game-versions/publication', verifyToken, requireManagementAccess, manage, withGameStorageWrite(publishGameManifest));
router.delete('/game-versions/publication/:id', verifyToken, requireManagementAccess, manage, withGameStorageWrite(deleteOldGamePublication));
router.get('/game-versions/assets', verifyToken, requireManagementAccess, manage, listReleaseAssets);
router.post('/game-versions/assets/background', verifyToken, requireManagementAccess, manage, receiveBackground, withGameStorageWrite(uploadReleaseBackground));
router.post('/game-versions/assets/fancy-menu', verifyToken, requireManagementAccess, manage, withGameStorageWrite(signFancyMenuUpload));
router.post('/game-versions/assets/forge', verifyToken, requireManagementAccess, manage, withGameStorageWrite(signForgeUpload));
router.post('/game-versions/assets/:profile/zip', verifyToken, requireManagementAccess, manage, withGameStorageWrite(signModpackUpload));
router.get('/game-versions', verifyToken, requireManagementAccess, manage, listReleases);
router.post('/game-versions', verifyToken, requireManagementAccess, manage, withGameStorageWrite(createRelease));
router.patch('/game-versions/:id', verifyToken, requireManagementAccess, manage, withGameStorageWrite(setReleasePublication));

router.delete('/game-versions/:id', verifyToken, requireManagementAccess, manage, withGameStorageWrite(deleteRelease));

export default router;

import { requireAdminAccess } from '../../../middlewares/adminAccess.js';
import { withGameStorageWrite } from '../../../controllers/admin/gestion/gameStorageController.js';
import express from 'express';
import multer from 'multer';
import { tmpdir } from 'node:os';
import { verifyToken } from '../../../middlewares/verifyToken.js';
import { checkPermissions } from '../../../middlewares/checkPermissions.js';
import { listMods, uploadMod, updateModDescription, downloadMod, setModAvailability, retireMod, modUploadLimit } from '../../../controllers/admin/gestion/gameModsController.js';

const router = express.Router();
const requireManagementAccess = requireAdminAccess('gestion');
const manage = checkPermissions(['system_information.gest']);
const receiveJar = multer({
  dest: tmpdir(),
  limits: { fileSize: modUploadLimit + 1, files: 1, fields: 2, fieldSize: 2048 },
}).single('file');

router.get('/game-mods', verifyToken, requireManagementAccess, manage, listMods);
router.post('/game-mods', verifyToken, requireManagementAccess, manage, (req, res, next) => {
  receiveJar(req, res, error => {
    if (!error) return next();
    if (error.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ message: 'El JAR supera el límite de 64 MiB.' });
    }
    return res.status(400).json({ message: 'No se pudo recibir el archivo.' });
  });
}, withGameStorageWrite(uploadMod));
router.get('/game-mods/:id/download', verifyToken, requireManagementAccess, manage, downloadMod);
router.patch('/game-mods/:id/availability', verifyToken, requireManagementAccess, manage, withGameStorageWrite(setModAvailability));
router.patch('/game-mods/:id/description', verifyToken, requireManagementAccess, manage, withGameStorageWrite(updateModDescription));
router.delete('/game-mods/:id', verifyToken, requireManagementAccess, manage, withGameStorageWrite(retireMod));

export default router;

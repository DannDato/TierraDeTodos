import express from 'express';
import multer from 'multer';
import { tmpdir } from 'node:os';
import { verifyToken } from '../../../middlewares/verifyToken.js';
import { checkPermissions } from '../../../middlewares/checkPermissions.js';
import { listMods, uploadMod, updateModDescription, downloadMod, setModAvailability, retireMod, modUploadLimit } from '../../../controllers/admin/gestion/gameModsController.js';

const router = express.Router();
const manage = checkPermissions(['system_information.gest']);
const receiveJar = multer({
  dest: tmpdir(),
  limits: { fileSize: modUploadLimit + 1, files: 1, fields: 2, fieldSize: 2048 },
}).single('file');

router.get('/game-mods', verifyToken, manage, listMods);
router.post('/game-mods', verifyToken, manage, (req, res, next) => {
  receiveJar(req, res, error => {
    if (!error) return next();
    if (error.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ message: 'El JAR supera el límite de 64 MiB.' });
    }
    return res.status(400).json({ message: 'No se pudo recibir el archivo.' });
  });
}, uploadMod);
router.get('/game-mods/:id/download', verifyToken, manage, downloadMod);
router.patch('/game-mods/:id/availability', verifyToken, manage, setModAvailability);
router.patch('/game-mods/:id/description', verifyToken, manage, updateModDescription);
router.delete('/game-mods/:id', verifyToken, manage, retireMod);

export default router;

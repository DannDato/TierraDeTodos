import express from 'express';
import { ctrlNews } from '../../controllers/user/newsController.js';
import { verifyToken } from '../../middlewares/verifyToken.js';
import { checkPermissions } from '../../middlewares/checkPermissions.js';
import { uploadsCheck } from '../../utils/uploadsCheck.js';

const router = express.Router();
const imageUpload = uploadsCheck({
  type: 'image', field: 'newsImage', maxSizeMb: 5, required: false,
  limits: { files: 1, fields: 5, fieldSize: 65535 },
});
const receiveArticle = (req, res, next) =>
  req.is('multipart/form-data') ? imageUpload(req, res, next) : next();
const receiveImage = uploadsCheck({ type: 'image', field: 'newsImage', maxSizeMb: 5, limits: { files: 1, fields: 0 } });
const active = (req, res, next) => req.user.account === 'ACTIVE'
  ? next()
  : res.status(403).json({ message: 'Tu cuenta debe estar activa para realizar esta acción.' });

router.get('/news', verifyToken, ctrlNews.getNews);
router.get('/news/types', verifyToken, ctrlNews.getNewsTypes);
router.get('/news/:id', verifyToken, ctrlNews.getNewsById);
router.get('/news/:id/comments', verifyToken, ctrlNews.getNewsComments);
router.post('/news/:id/likes', verifyToken, active, ctrlNews.toggleNewsLike);
router.post('/news', verifyToken, active, checkPermissions(['news.create']), receiveArticle, ctrlNews.createNews);
router.put('/news/:id', verifyToken, active, checkPermissions(['news.edit']), receiveArticle, ctrlNews.updateNews);
router.delete('/news/:id', verifyToken, active, checkPermissions(['news.delete']), ctrlNews.deleteNews);
router.post('/news/:id/image', verifyToken, active, checkPermissions(['news.edit']), receiveImage, ctrlNews.updateNews);
router.post('/news/:id/comments', verifyToken, active, ctrlNews.createNewsComment);
router.post('/news/:id/comments/:commentId/likes', verifyToken, active, ctrlNews.toggleCommentLike);

export default router;

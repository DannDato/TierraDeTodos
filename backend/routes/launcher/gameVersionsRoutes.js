import express from 'express';
import { assignGameIdentity } from '../../controllers/launcher/gameIdentityController.js';
import { getGameVersion, getPublishedBackground } from '../../controllers/launcher/gameVersionsController.js';
import { verifyToken } from '../../middlewares/verifyToken.js';

import { models } from '../../models/index.js';

const router = express.Router();

router.get('/account-status', verifyToken, async (req, res, next) => {
  try {
    const { id, account } = req.user;
    const [avatar, suspension] = await Promise.all([
      models.user_profile_images.findOne({
        attributes: ['img'],
        where: { userId: id },
        order: [['id', 'DESC']],
      }),
      account === 'BANNED' ? models.user_status_history.findOne({
        attributes: ['reason'],
        where: { user: id, new_status: account },
        order: [['created_at', 'DESC'], ['id', 'DESC']],
      }) : null,
    ]);

    res.set('Cache-Control', 'no-store');
    return res.json({ user: {
      avatarUrl: avatar?.img ?? null,
      status: account,
      status_reason: suspension?.reason ?? null,
    } });
  } catch (error) {
    return next(error);
  }
});

router.post('/game-identity', verifyToken, assignGameIdentity);

router.get('/game-versions/background', getPublishedBackground);
router.get('/game-versions/:profile/manifest', verifyToken, (req, res, next) => {
  if (req.user.account === 'ACTIVE') return next();
  return res.status(403).json({ message: 'Tu cuenta debe estar activa para consultar el manifiesto.' });
}, getGameVersion);

export default router;

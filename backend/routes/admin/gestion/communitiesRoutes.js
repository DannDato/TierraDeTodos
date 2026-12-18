import { requireAdminAccess } from '../../../middlewares/adminAccess.js';
import express from 'express';

import communitiesController from '../../../controllers/admin/gestion/communitiesController.js';
import { verifyToken } from '../../../middlewares/verifyToken.js';
import { checkPermissions } from '../../../middlewares/checkPermissions.js';

const router = express.Router();
const requireManagementAccess = requireAdminAccess('gestion');

const requireActiveAccount = (req, res, next) => {
  if (req.user?.account !== 'ACTIVE') return res.status(403).json({ message: 'Tu cuenta debe estar activa para administrar comunidades.' });
  return next();
};

const canView = checkPermissions(['communities.view']);
const canManage = checkPermissions(['communities.gest']);
const canRemove = checkPermissions(['communities.remove']);

router.get('/communities', verifyToken, requireManagementAccess, canView, communitiesController.getAll);
router.put('/communities/:id', verifyToken, requireManagementAccess, requireActiveAccount, canManage, communitiesController.update);
router.delete('/communities/:id/logo', verifyToken, requireManagementAccess, requireActiveAccount, canManage, communitiesController.removeLogo);
router.delete('/communities/:id', verifyToken, requireManagementAccess, requireActiveAccount, canRemove, communitiesController.deleteCommunity);
router.get('/communities/:id/member-options', verifyToken, requireManagementAccess, canManage, checkPermissions(['users.edit']), communitiesController.getMemberOptions);
router.post('/communities/:id/bulk-action', verifyToken, requireManagementAccess, requireActiveAccount, canManage, checkPermissions(['users.edit']), communitiesController.bulkAction);

export default router;


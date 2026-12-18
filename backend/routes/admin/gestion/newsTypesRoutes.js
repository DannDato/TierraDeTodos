import { requireAdminAccess } from '../../../middlewares/adminAccess.js';
import express from 'express';

import { ctrlNewsTypes } from '../../../controllers/admin/gestion/newsTypesController.js';
import { verifyToken } from '../../../middlewares/verifyToken.js';
import { checkPermissions } from '../../../middlewares/checkPermissions.js';

const router = express.Router();
const requireManagementAccess = requireAdminAccess('gestion');

router.get('/news-types', verifyToken, requireManagementAccess, checkPermissions(['catalog.news_type.view']), ctrlNewsTypes.getAll);
router.post('/news-types', verifyToken, requireManagementAccess, checkPermissions(['catalog.news_type.gest']), ctrlNewsTypes.create);
router.put('/news-types/:id', verifyToken, requireManagementAccess, checkPermissions(['catalog.news_type.edit']), ctrlNewsTypes.update);
router.delete('/news-types/:id', verifyToken, requireManagementAccess, checkPermissions(['catalog.news_type.remove']), ctrlNewsTypes.remove);

export default router;


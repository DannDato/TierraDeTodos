import { requireAdminAccess } from '../../../middlewares/adminAccess.js';
import express from 'express';

import { ctrlEditions } from '../../../controllers/admin/gestion/editionsController.js';
import { verifyToken } from '../../../middlewares/verifyToken.js';
import { checkPermissions } from '../../../middlewares/checkPermissions.js';

const router = express.Router();
const requireManagementAccess = requireAdminAccess('gestion');

router.get('/editions', verifyToken, requireManagementAccess, checkPermissions(['editions.view']), ctrlEditions.getEditions);
router.post('/editions', verifyToken, requireManagementAccess, checkPermissions(['editions.gest']), ctrlEditions.createEdition);
router.get('/editions/:id/resources', verifyToken, requireManagementAccess, checkPermissions(['editions.view']), ctrlEditions.getEditionResources);
router.put('/editions/:id', verifyToken, requireManagementAccess, checkPermissions(['editions.edit']), ctrlEditions.updateEdition);
router.patch('/editions/:id/open', verifyToken, requireManagementAccess, checkPermissions(['editions.gest']), ctrlEditions.openEdition);
router.patch('/editions/:id/close', verifyToken, requireManagementAccess, checkPermissions(['editions.gest']), ctrlEditions.closeEdition);
router.post('/editions/:id/dates', verifyToken, requireManagementAccess, checkPermissions(['editions.gest']), ctrlEditions.createEditionDate);
router.put('/editions/:id/dates/:dateId', verifyToken, requireManagementAccess, checkPermissions(['editions.edit']), ctrlEditions.updateEditionDate);
router.delete('/editions/:id/dates/:dateId', verifyToken, requireManagementAccess, checkPermissions(['editions.remove']), ctrlEditions.deleteEditionDate);
router.post('/editions/:id/dates/import-previous', verifyToken, requireManagementAccess, checkPermissions(['editions.gest']), ctrlEditions.importDatesFromPreviousEdition);
router.post('/editions/:id/rules', verifyToken, requireManagementAccess, checkPermissions(['editions.gest']), ctrlEditions.createEditionRule);
router.put('/editions/:id/rules/:ruleId', verifyToken, requireManagementAccess, checkPermissions(['editions.edit']), ctrlEditions.updateEditionRule);
router.delete('/editions/:id/rules/:ruleId', verifyToken, requireManagementAccess, checkPermissions(['editions.remove']), ctrlEditions.deleteEditionRule);
router.post('/editions/:id/rules/import-previous', verifyToken, requireManagementAccess, checkPermissions(['editions.gest']), ctrlEditions.importRulesFromPreviousEdition);
router.delete('/editions/:id', verifyToken, requireManagementAccess, checkPermissions(['editions.remove']), ctrlEditions.deleteEdition);

export default router;


import { requireAdminAccess } from '../../../middlewares/adminAccess.js';
import express from 'express';

import { ctrlTicketCatalogs } from '../../../controllers/admin/gestion/ticketCatalogsController.js';
import { verifyToken } from '../../../middlewares/verifyToken.js';
import { checkPermissions } from '../../../middlewares/checkPermissions.js';

const router = express.Router();
const requireManagementAccess = requireAdminAccess('gestion');

router.get('/ticket-catalogs', verifyToken, requireManagementAccess, checkPermissions(['ticket_catalogs.view']), ctrlTicketCatalogs.getCatalogs);

router.post('/ticket-catalogs/types', verifyToken, requireManagementAccess, checkPermissions(['ticket_catalogs.gest']), ctrlTicketCatalogs.createType);
router.put('/ticket-catalogs/types/:id', verifyToken, requireManagementAccess, checkPermissions(['ticket_catalogs.edit']), ctrlTicketCatalogs.updateType);
router.delete('/ticket-catalogs/types/:id', verifyToken, requireManagementAccess, checkPermissions(['ticket_catalogs.remove']), ctrlTicketCatalogs.deleteType);

router.post('/ticket-catalogs/priorities', verifyToken, requireManagementAccess, checkPermissions(['ticket_catalogs.gest']), ctrlTicketCatalogs.createPriority);
router.put('/ticket-catalogs/priorities/:id', verifyToken, requireManagementAccess, checkPermissions(['ticket_catalogs.edit']), ctrlTicketCatalogs.updatePriority);
router.delete('/ticket-catalogs/priorities/:id', verifyToken, requireManagementAccess, checkPermissions(['ticket_catalogs.remove']), ctrlTicketCatalogs.deletePriority);

export default router;


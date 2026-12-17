import express from 'express';

import { ctrlAdminReports } from '../../controllers/admin/reportsController.js';
import { verifyToken } from '../../middlewares/verifyToken.js';
import { checkPermissions } from '../../middlewares/checkPermissions.js';

const router = express.Router();
router.use('/reports/tickets', verifyToken, (req, res, next) => {
  if (req.user.account !== 'ACTIVE') return res.status(403).json({ message: 'Tu cuenta debe estar activa para administrar tickets.' });
  return next();
});

router.get('/reports/tickets', checkPermissions(['tickets.view', 'tickets.manage', 'tickets.police']), ctrlAdminReports.getTickets);
router.get('/reports/tickets/:id/messages', checkPermissions(['tickets.view', 'tickets.manage', 'tickets.police']), ctrlAdminReports.getMessages);
router.post('/reports/tickets/:id/messages', checkPermissions(['tickets.manage', 'tickets.police']), ctrlAdminReports.addMessageAsSystem);
router.patch('/reports/tickets/:id/close', checkPermissions(['tickets.close']), ctrlAdminReports.closeTicket);
router.patch('/reports/tickets/:id/reject', checkPermissions(['tickets.close']), ctrlAdminReports.rejectTicket);

export default router;


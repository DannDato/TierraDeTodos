import express from "express";

import { ctrlUsers } from "../../../controllers/admin/users/usersController.js";
import { verifyToken } from "../../../middlewares/verifyToken.js";
import { checkPermissions } from "../../../middlewares/checkPermissions.js";

const router = express.Router();
const requireActiveAdmin = (req, res, next) => req.user.account === 'ACTIVE'
  ? next() : res.status(403).json({ message: 'Tu cuenta debe estar activa.' });

router.get('/users', verifyToken, checkPermissions(['users.view']), ctrlUsers.getUsersAdminList);
router.get('/user/:id', verifyToken, checkPermissions(['users.view']), ctrlUsers.getAdminUserById);
router.patch('/user/:id/details', verifyToken, requireActiveAdmin, checkPermissions(['users.edit']), ctrlUsers.updateAdminUserDetails);
router.patch('/user/:id/role', verifyToken, requireActiveAdmin, checkPermissions(['users.edit']), ctrlUsers.updateAdminUserRole);
router.patch('/user/:id/permissions', verifyToken, requireActiveAdmin, checkPermissions(['users.edit']), checkPermissions(['permissions.edit']), ctrlUsers.updateAdminUserPermissions);

export default router;


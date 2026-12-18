import { requireAdminAccess } from '../../../middlewares/adminAccess.js';
import express from "express";

import { ctrlUsers } from "../../../controllers/admin/users/usersController.js";
import { verifyToken } from "../../../middlewares/verifyToken.js";
import { checkPermissions } from "../../../middlewares/checkPermissions.js";

const router = express.Router();
const requireUsersAccess = requireAdminAccess('users');

router.get('/users', verifyToken, requireUsersAccess, checkPermissions(['users.view']), ctrlUsers.getUsersAdminList);
router.get('/user/:id', verifyToken, requireUsersAccess, checkPermissions(['users.view']), ctrlUsers.getAdminUserById);
router.patch('/user/:id/details', verifyToken, requireUsersAccess, checkPermissions(['users.edit']), ctrlUsers.updateAdminUserDetails);
router.patch('/user/:id/role', verifyToken, requireUsersAccess, checkPermissions(['users.edit']), ctrlUsers.updateAdminUserRole);
router.patch('/user/:id/permissions', verifyToken, requireUsersAccess, checkPermissions(['users.edit']), checkPermissions(['permissions.edit']), ctrlUsers.updateAdminUserPermissions);

export default router;


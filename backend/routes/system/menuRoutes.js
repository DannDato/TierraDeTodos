import { requireAdminAccess } from '../../middlewares/adminAccess.js';
import express from "express";

import { ctrlMenu } from "../../controllers/system/menuController.js";
import { verifyToken } from "../../middlewares/verifyToken.js";
import { checkPermissions } from "../../middlewares/checkPermissions.js";

const router = express.Router();

router.get("/menu", verifyToken, ctrlMenu.getUserMenu);
router.get("/menu/admin", verifyToken, requireAdminAccess('gestion'), checkPermissions(['system.view']), ctrlMenu.getAdminMenu);
router.post("/menu/admin", verifyToken, requireAdminAccess('gestion'), checkPermissions(['system.gest']), ctrlMenu.createMenuItem);
router.put("/menu/admin/:id", verifyToken, requireAdminAccess('gestion'), checkPermissions(['system.gest']), ctrlMenu.updateMenuItem);
router.delete("/menu/admin/:id", verifyToken, requireAdminAccess('gestion'), checkPermissions(['system.gest']), ctrlMenu.deleteMenuItem);

export default router;


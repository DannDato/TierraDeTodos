import { authRateLimit } from '../../middlewares/authRateLimit.js';
import express from "express";
import PasswordRecoveryController from "../../controllers/auth/passwordRecoveryController.js";

const router = express.Router();

router.post("/request-password-recovery", PasswordRecoveryController.requestPasswordRecovery);
router.post("/reset-password", authRateLimit(30), PasswordRecoveryController.resetPassword);

export default router;


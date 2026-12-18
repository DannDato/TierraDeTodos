import express from "express";

import { ctrlAuthenticate } from "../../controllers/auth/authenticateController.js";
import { ctrlLogout } from "../../controllers/auth/logoutController.js";
import { ctrlRegister } from "../../controllers/auth/registerController.js";
import { ctrlVerify } from "../../controllers/auth/verifyController.js";
import { verifyToken } from "../../middlewares/verifyToken.js";
import { ctrlGoogleAuth } from "../../controllers/auth/googleAuthController.js";
import { ctrlTwitchAuth } from "../../controllers/auth/twitchAuthController.js";
import { ctrlDiscordAuth } from "../../controllers/auth/discordAuthController.js";

import { ctrlLauncherAuth } from "../../controllers/auth/launcherAuthController.js";

import { authRateLimit } from '../../middlewares/authRateLimit.js';

const router = express.Router();
router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

router.post("/login", authRateLimit(40), ctrlAuthenticate.authenticate);
router.post("/launcher/authorize", verifyToken, authRateLimit(30), ctrlLauncherAuth.authorize);
router.post("/launcher/exchange", authRateLimit(30), ctrlLauncherAuth.exchange);
router.post("/register", authRateLimit(10), ctrlRegister.register);
router.post("/verify-code", authRateLimit(30), ctrlVerify.verifyAccess);
router.post("/resend-verify-code", authRateLimit(15), ctrlVerify.resendAccessCode);
router.post("/logout", verifyToken, ctrlLogout.logout);

// Rutas para loggeo con google
router.get("/google/config",ctrlGoogleAuth.getGoogleConfig);
router.post("/google/complete-registration", authRateLimit(15), ctrlGoogleAuth.completeRegistration);
router.get("/google/accounts", verifyToken, ctrlGoogleAuth.listConnectedAccounts);
router.post("/google/accounts", verifyToken, ctrlGoogleAuth.connectGoogleAccount);
router.delete("/google/accounts/:id", verifyToken, ctrlGoogleAuth.removeConnectedAccount);
router.get("/twitch/config", ctrlTwitchAuth.getConfig);
router.get("/twitch/start", authRateLimit(30), ctrlTwitchAuth.start);
router.get("/twitch/connect", verifyToken, authRateLimit(20), ctrlTwitchAuth.start);
router.get("/twitch/callback", ctrlTwitchAuth.callback);
router.post("/twitch/exchange", authRateLimit(30), ctrlTwitchAuth.exchangeResult);
router.get("/discord/connect", verifyToken, authRateLimit(20), ctrlDiscordAuth.start);
router.get("/discord/callback", ctrlDiscordAuth.callback);
router.post("/discord/exchange", authRateLimit(30), verifyToken, ctrlDiscordAuth.exchangeResult);
router.post("/external/complete-registration", authRateLimit(15), ctrlGoogleAuth.completeRegistration);


/*
|--------------------------------------------------------------------------
| POST /auth/google
|--------------------------------------------------------------------------
|
| Body:
|
| {
|     "credential": "<GOOGLE_ID_TOKEN>"
| }
|
| Flujo:
|
| Google
|   ↓
| frontend recibe credential
|   ↓
| POST /auth/google
|   ↓
| GoogleAuthController
|   ↓
| verifyIdToken()
|   ↓
| buscar/crear Users
|   ↓
| comprobar UserDevices
|   ↓
| ┌───────────────┬─────────────────────┐
| │ AUTHORIZED    │ dispositivo nuevo   │
| │               │                     │
| │ JWT TDT       │ código por correo   │
| │ Session       │ verify-code         │
| └───────────────┴─────────────────────┘
|
*/

router.post("/google", authRateLimit(40),ctrlGoogleAuth.authenticate);


export default router;


import { requireAdminAccess } from '../../middlewares/adminAccess.js';
import express from 'express';

import { ctrlAchievements } from '../../controllers/system/achievementsController.js';
import { verifyToken } from '../../middlewares/verifyToken.js';
import { checkPermissions } from '../../middlewares/checkPermissions.js';
import { uploadsCheck } from '../../utils/uploadsCheck.js';

const router = express.Router();
const requireManagementAccess = requireAdminAccess('gestion');
const requireEmblemsAccess = requireAdminAccess('emblems');

router.get('/achievements/catalog', verifyToken, requireManagementAccess, checkPermissions(['emblems.view', 'emblems.gest']), checkPermissions(['goals.view', 'goals.gest']), ctrlAchievements.getAchievementCatalog);

router.get('/achievements/assignment-catalog', verifyToken, requireEmblemsAccess, checkPermissions(['emblems.give']), ctrlAchievements.getAssignmentCatalog);
router.get('/achievements/users', verifyToken, requireEmblemsAccess, checkPermissions(['emblems.give']), ctrlAchievements.getAssignableUsers);
router.get('/achievements/user-emblems', verifyToken, requireEmblemsAccess, checkPermissions(['emblems.give']), ctrlAchievements.getUserEmblems);
router.post('/achievements/user-emblems', verifyToken, requireEmblemsAccess, checkPermissions(['emblems.give']), ctrlAchievements.createUserEmblem);
router.patch('/achievements/user-emblems/:id', verifyToken, requireEmblemsAccess, checkPermissions(['emblems.give']), ctrlAchievements.updateUserEmblem);
router.delete('/achievements/user-emblems/:id', verifyToken, requireEmblemsAccess, checkPermissions(['emblems.give']), ctrlAchievements.deleteUserEmblem);

router.get('/achievements/emblems', verifyToken, requireManagementAccess, checkPermissions(['emblems.view']), ctrlAchievements.getEmblems);
router.post('/achievements/emblems/upload-icon', verifyToken, requireManagementAccess, checkPermissions(['emblems.gest', 'emblems.edit']), uploadsCheck({ type: 'image', field: 'emblemIcon', maxSizeMb: 5 }), ctrlAchievements.uploadEmblemIcon);
router.post('/achievements/emblems', verifyToken, requireManagementAccess, checkPermissions(['emblems.gest']), ctrlAchievements.createEmblem);
router.put('/achievements/emblems/:id', verifyToken, requireManagementAccess, checkPermissions(['emblems.edit']), ctrlAchievements.updateEmblem);
router.delete('/achievements/emblems/:id', verifyToken, requireManagementAccess, checkPermissions(['emblems.remove']), ctrlAchievements.deleteEmblem);

router.get('/achievements/goals', verifyToken, requireManagementAccess, checkPermissions(['goals.view']), ctrlAchievements.getGoals);
router.get('/achievements/catalog-v2', verifyToken, requireManagementAccess, checkPermissions(['goals.view']), ctrlAchievements.getAchievements);
router.get('/achievements/stat-definitions', verifyToken, requireManagementAccess, checkPermissions(['goals.view']), ctrlAchievements.getStatDefinitions);
router.post('/achievements/catalog-v2', verifyToken, requireManagementAccess, checkPermissions(['goals.gest']), ctrlAchievements.createAchievement);
router.put('/achievements/catalog-v2/:id', verifyToken, requireManagementAccess, checkPermissions(['goals.edit']), ctrlAchievements.updateAchievement);
router.delete('/achievements/catalog-v2/:id', verifyToken, requireManagementAccess, checkPermissions(['goals.remove']), ctrlAchievements.deleteAchievement);
router.post('/achievements/goals', verifyToken, requireManagementAccess, checkPermissions(['goals.gest']), ctrlAchievements.createGoal);
router.put('/achievements/goals/:id', verifyToken, requireManagementAccess, checkPermissions(['goals.edit']), ctrlAchievements.updateGoal);
router.delete('/achievements/goals/:id', verifyToken, requireManagementAccess, checkPermissions(['goals.remove']), ctrlAchievements.deleteGoal);

export default router;

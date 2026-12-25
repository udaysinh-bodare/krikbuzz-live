import { Router } from 'express';
import { getAdminStats } from '../controllers/matchController.js';
import {
  createMatchAdmin,
  deleteChatAdmin,
  deleteMatchAdmin,
  deleteUserAdmin,
  getChatsAdmin,
  getMatchesAdmin,
  getPredictionsAdmin,
  getUsersAdmin,
  updateMatchAdmin,
  updateUserRoleAdmin,
} from '../controllers/adminController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';

const router = Router();

// Enforce authentication + server-side admin role across ALL /api/admin/* endpoints
router.use(requireAuth, requireRole('admin'));

router.get('/stats', asyncHandler(getAdminStats));

router.get('/matches', asyncHandler(getMatchesAdmin));
router.post('/matches', asyncHandler(createMatchAdmin));
router.patch('/matches/:id', asyncHandler(updateMatchAdmin));
router.delete('/matches/:id', asyncHandler(deleteMatchAdmin));

router.get('/users', asyncHandler(getUsersAdmin));
router.patch('/users/:id/role', asyncHandler(updateUserRoleAdmin));
router.delete('/users/:id', asyncHandler(deleteUserAdmin));

router.get('/chats', asyncHandler(getChatsAdmin));
router.delete('/chats/:id', asyncHandler(deleteChatAdmin));

router.get('/predictions', asyncHandler(getPredictionsAdmin));

export default router;

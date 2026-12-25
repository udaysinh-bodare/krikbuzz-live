import { Router } from 'express';
import {
  askMatch,
  createChatMessage,
  createPrediction,
  getMatchBalls,
  getMatchById,
  getMatches,
  getMatchLeaderboard,
  getMyMatchPredictions,
  listChatMessages,
  simulateMatch,
} from '../controllers/matchController.js';
import { optionalAuth, requireAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { askRateLimiter, chatRateLimiter } from '../middleware/rateLimit.js';

const router = Router();

router.get('/', asyncHandler(getMatches));
router.get('/:id', asyncHandler(getMatchById));
router.get('/:id/balls', asyncHandler(getMatchBalls));
router.get('/:id/leaderboard', asyncHandler(getMatchLeaderboard));
router.get('/:id/predictions/me', requireAuth, asyncHandler(getMyMatchPredictions));
router.post('/:id/predictions', requireAuth, asyncHandler(createPrediction));
router.get('/:id/chat', asyncHandler(listChatMessages));
router.post('/:id/chat', requireAuth, chatRateLimiter.middleware, asyncHandler(createChatMessage));
router.post('/:id/ask', optionalAuth, askRateLimiter.middleware, asyncHandler(askMatch));
router.post('/:id/simulate', requireAuth, requireRole('admin'), asyncHandler(simulateMatch));

export default router;

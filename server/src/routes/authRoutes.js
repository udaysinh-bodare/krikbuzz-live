import { Router } from 'express';
import { login, me, profile, signup } from '../controllers/authController.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { authRateLimiter } from '../middleware/rateLimit.js';

const router = Router();

router.post('/signup', authRateLimiter.middleware, asyncHandler(signup));
router.post('/login', authRateLimiter.middleware, asyncHandler(login));
router.get('/me', requireAuth, asyncHandler(me));
router.get('/profile', requireAuth, asyncHandler(profile));

export default router;

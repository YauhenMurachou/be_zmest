import { asyncHandler } from '../middleware/asyncHandler';
import { Router } from 'express';
import { getUsers } from '../controllers/users.controller';
import { optionalAuthenticateToken } from '../middleware/auth.middleware';

const router = Router();

router.get('/', optionalAuthenticateToken, asyncHandler(getUsers));

export default router;


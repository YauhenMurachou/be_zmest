import { Router } from 'express';
import { createChatTicket, sendChatMessage } from '../controllers/chat.controller';
import { authenticateToken } from '../middleware/auth.middleware';

const router = Router();

router.post('/ticket', authenticateToken, createChatTicket);
router.post('/messages', authenticateToken, sendChatMessage);

export default router;

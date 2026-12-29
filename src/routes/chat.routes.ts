import { NextFunction, Response, Router } from 'express';
import { createChatTicket, sendChatMessage } from '../controllers/chat.controller';
import { authenticateToken } from '../middleware/auth.middleware';
import { AuthenticatedRequest } from '../types/request.types';

const router = Router();
const windowMs = 10_000;

// Accounts behind the same NAT have independent budgets. Ticket retries never
// consume the message budget, and each idle account is evicted after one window.
const limitRequests = (limit: number) => {
  const requests = new Map<number, { count: number; until: number }>();
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.sendStatus(401);
      return;
    }
    const { userId } = req.user;
    const now = Date.now();
    let bucket = requests.get(userId);
    if (!bucket || bucket.until <= now) {
      bucket = { count: 0, until: now + windowMs };
      requests.set(userId, bucket);
      setTimeout(() => {
        if (requests.get(userId) === bucket) {
          requests.delete(userId);
        }
      }, windowMs).unref();
    }
    if (bucket.count >= limit) {
      res.set('Retry-After', String(Math.ceil((bucket.until - now) / 1000)));
      res.status(429).json({ resultCode: 1, messages: ['Too many chat requests'], data: {} });
      return;
    }
    bucket.count++;
    next();
  };
};

router.post('/ticket', authenticateToken, limitRequests(8), createChatTicket);
router.post('/messages', authenticateToken, limitRequests(12), sendChatMessage);

export default router;

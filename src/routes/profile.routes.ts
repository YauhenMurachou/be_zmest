import { asyncHandler } from '../middleware/asyncHandler';
import { RequestHandler, Router } from 'express';
import multer from 'multer';
import {
  getProfile,
  getStatus,
  updateStatusHandler,
  updateProfileHandler,
  updatePhotoHandler,
} from '../controllers/profile.controller';
import { authenticateToken } from '../middleware/auth.middleware';

const router = Router();
const parsePhoto = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 0, parts: 1 },
}).single('image');

const receivePhoto: RequestHandler = (request, response, next) => {
  parsePhoto(request, response, (error: unknown) => {
    if (!error) {
      next();
      return;
    }

    const tooLarge = error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE';
    response.status(tooLarge ? 413 : 400).json({
      resultCode: 1,
      messages: [tooLarge ? 'Image exceeds 5 MiB' : 'Expected one image in the image field'],
      data: {},
    });
  });
};

router.get('/:userId', asyncHandler(getProfile));
router.get('/status/:userId', asyncHandler(getStatus));
router.put('/status', authenticateToken, asyncHandler(updateStatusHandler));
router.put('/', authenticateToken, updateProfileHandler);
router.put('/photo', authenticateToken, receivePhoto, updatePhotoHandler);
router.delete('/photo', authenticateToken, updatePhotoHandler);

export default router;


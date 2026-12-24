import express, { Express } from 'express';
import cors from 'cors';
import authRoutes from './routes/auth.routes';
import postRoutes from './routes/post.routes';
import usersRoutes from './routes/users.routes';
import profileRoutes from './routes/profile.routes';
import followRoutes from './routes/follow.routes';
import securityRoutes from './routes/security.routes';
import chatRoutes from './routes/chat.routes';
import dialogRoutes from './routes/dialog.routes';
import { errorHandler } from './middleware/error.middleware';

export const createApp = (): Express => {
  const app = express();
  if (process.env.TRUSTED_PROXY_ADDRESSES) {
    app.set('trust proxy', process.env.TRUSTED_PROXY_ADDRESSES);
  }

  const corsOptions = {
    origin: process.env.FRONTEND_URL || '*',
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    exposedHeaders: ['Authorization', 'X-Auth-Token'],
  };

  app.use(cors(corsOptions));
  if (process.env.NODE_ENV === 'production') {
    app.use(['/api/auth', '/api/chat'], (request, response, next) => {
      if (request.secure) {
        next();
        return;
      }

      response.status(403).json({
        resultCode: 1,
        messages: ['HTTPS is required for authentication'],
        data: {},
      });
    });
  }
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  // API endpoints
  app.use('/api/auth', authRoutes);
  app.use('/api/users', usersRoutes);
  app.use('/api/profile', profileRoutes);
  app.use('/api/follow', followRoutes);
  app.use('/api/security', securityRoutes);
  app.use('/api/chat', chatRoutes);
  app.use('/api/dialogs', dialogRoutes);
  app.use('/api/posts', postRoutes);

  app.get('/health', (_request, response) => {
    response.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  app.use(errorHandler);

  return app;
};


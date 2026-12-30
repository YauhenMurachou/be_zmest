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
  app.disable('x-powered-by');
  app.use('/api', (_request, response, next) => {
    response.set('X-Content-Type-Options', 'nosniff');
    response.set('Cache-Control', 'no-store');
    next();
  });
  const frontend = process.env.FRONTEND_URL;
  if (
    process.env.NODE_ENV === 'production' &&
    (!frontend || !frontend.startsWith('https://') || new URL(frontend).origin !== frontend)
  ) {
    throw new Error('Set FRONTEND_URL to the HTTPS origin of the frontend without a path');
  }

  if (process.env.TRUSTED_PROXY_ADDRESSES) {
    app.set('trust proxy', process.env.TRUSTED_PROXY_ADDRESSES);
  } else if (process.env.RENDER_FREE_PROXY === 'true') {
    if (process.env.RENDER !== 'true' || process.env.RENDER_SERVICE_TYPE !== 'web') {
      throw new Error('RENDER_FREE_PROXY requires a Render Free web service');
    }
    // Free web services only receive public traffic via Render's HTTPS ingress.
    // Trust the direct hop only. Revisit this before enabling private networking.
    app.set('trust proxy', 1);
  }

  const corsOptions = {
    origin: frontend || '*',
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    exposedHeaders: ['Authorization', 'X-Auth-Token'],
  };

  app.use(cors(corsOptions));
  if (process.env.NODE_ENV === 'production') {
    app.use('/api', (request, response, next) => {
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
  app.use(express.urlencoded({ extended: false }));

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
    response.set('Cache-Control', 'no-store').json({
      status: 'ok',
      timestamp: new Date().toISOString(),
    });
  });

  app.use(errorHandler);

  return app;
};


import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';

export const errorHandler = (
  error: Error,
  _request: Request,
  response: Response,
  _next: NextFunction
): void => {
  if (error instanceof ZodError) {
    const messages = error.issues.map(issue => issue.message);

    response.status(400).json({
      resultCode: 1,
      messages,
      data: {},
    });
    return;
  }

  if ('type' in error && (error.type === 'entity.parse.failed' || error.type === 'entity.too.large')) {
    const tooLarge = error.type === 'entity.too.large';
    response.status(tooLarge ? 413 : 400).json({
      resultCode: 1,
      messages: [tooLarge ? 'Request too large' : 'Invalid request body'],
      data: {},
    });
    return;
  }

  if ('code' in error && error.code === '23503') {
    response.status(404).json({ resultCode: 1, messages: ['Resource not found'], data: {} });
    return;
  }

  if (error.message === 'Invalid email or password') {
    response.status(401).json({
      resultCode: 1,
      messages: [error.message],
      data: {},
    });
    return;
  }

  if (error.message === 'Post not found' || error.message === 'User not found') {
    response.status(404).json({
      resultCode: 1,
      messages: [error.message],
      data: {},
    });
    return;
  }

  if (
    error.message === 'You do not have permission to update this post' ||
    error.message === 'You do not have permission to delete this post' ||
    error.message === 'Follow this person to start a conversation'
  ) {
    response.status(403).json({
      resultCode: 1,
      messages: [error.message],
      data: {},
    });
    return;
  }

  if ('code' in error && error.code === '23505') {
    response.status(409).json({
      resultCode: 1,
      messages: ['constraint' in error && error.constraint === 'users_username_key'
        ? 'Username already taken'
        : 'Resource already exists'],
      data: {},
    });
    return;
  }

  console.error('Request failed', { code: 'code' in error ? error.code : 'unknown' });
  response.status(500).json({
    resultCode: 1,
    messages: ['Internal server error'],
    data: {},
  });
};


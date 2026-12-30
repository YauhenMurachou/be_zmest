import { RequestHandler, Response } from 'express';
import { AuthenticatedRequest } from '../types/request.types';

// Express 4 needs an explicit handoff for rejected async handlers.
export const asyncHandler = (
  handler: (request: AuthenticatedRequest, response: Response) => Promise<void>,
): RequestHandler => (request, response, next) => {
  handler(request, response).catch(next);
};

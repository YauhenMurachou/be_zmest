import { NextFunction, Response } from 'express';
import { issueChatTicket, postChatMessage } from '../services/chat.service';
import { AuthenticatedRequest } from '../types/request.types';
import { chatMessageSchema } from '../utils/validation.util';

export const createChatTicket = (request: AuthenticatedRequest, response: Response): void => {
  if (!request.user?.exp) {
    response.status(401).json({ resultCode: 1, messages: ['Session required'], data: {} });
    return;
  }

  const ticket = issueChatTicket(request.user.userId, request.user.exp * 1000);
  response.set('Cache-Control', 'no-store').json({ resultCode: 0, messages: [], data: { ticket } });
};

export const sendChatMessage = async (
  request: AuthenticatedRequest,
  response: Response,
  next: NextFunction,
): Promise<void> => {
  if (!request.user) {
    response.status(401).json({ resultCode: 1, messages: ['Session required'], data: {} });
    return;
  }

  try {
    const { message } = chatMessageSchema.parse(request.body);
    const saved = await postChatMessage(request.user.userId, message);
    response.status(201).json({ resultCode: 0, messages: [], data: { id: saved.id } });
  } catch (error) {
    next(error);
  }
};

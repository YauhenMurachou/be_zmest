import { NextFunction, Response } from 'express';
import { AuthenticatedRequest } from '../types/request.types';
import {
  getProfileByUserId,
  getStatusByUserId,
  updateProfile,
  updateProfilePhotos,
  updateStatus,
} from '../services/profile.service';
import { createAvatar } from '../utils/avatar.util';
import { isValidId, profileSchema } from '../utils/validation.util';

export const getProfile = async (
  request: AuthenticatedRequest,
  response: Response,
): Promise<void> => {
  const userId = Number(request.params.userId);

  if (!isValidId(userId)) {
    response.status(400).json({
      resultCode: 1,
      messages: ['Invalid user ID'],
      data: {},
    });
    return;
  }

  const profile = await getProfileByUserId(userId);

  if (!profile) {
    response.status(404).json({
      resultCode: 1,
      messages: ['User not found'],
      data: {},
    });
    return;
  }

  response.status(200).json(profile);
};

export const getStatus = async (
  request: AuthenticatedRequest,
  response: Response,
): Promise<void> => {
  const userId = Number(request.params.userId);

  if (!isValidId(userId)) {
    response.status(400).send('');
    return;
  }

  const status = await getStatusByUserId(userId);
  response.type('text/plain').status(200).send(status);
};

export const updateStatusHandler = async (
  request: AuthenticatedRequest,
  response: Response,
): Promise<void> => {
  if (!request.user) {
    response.status(401).json({
      resultCode: 1,
      messages: ['Unauthorized'],
      data: {},
    });
    return;
  }

  const status: unknown = request.body?.status;

  if (typeof status !== 'string' || status.length > 300 || status.includes('\0')) {
    response.status(400).json({
      resultCode: 1,
      messages: ['Invalid status'],
      data: {},
    });
    return;
  }

  await updateStatus(request.user.userId, status);

  response.status(200).json({
    resultCode: 0,
    messages: [],
    data: {},
  });
};

export const updateProfileHandler = async (
  request: AuthenticatedRequest,
  response: Response,
  next: NextFunction,
): Promise<void> => {
  if (!request.user) {
    response.status(401).json({
      resultCode: 1,
      messages: ['Unauthorized'],
      data: {},
    });
    return;
  }

  try {
    const input = profileSchema.parse(request.body);
    await updateProfile(request.user.userId, input);
  } catch (error) {
    next(error);
    return;
  }

  response.status(200).json({
    resultCode: 0,
    messages: [],
    data: {},
  });
};

export const updatePhotoHandler = async (
  request: AuthenticatedRequest,
  response: Response,
  next: NextFunction,
): Promise<void> => {
  if (!request.user) {
    response.status(401).json({ resultCode: 1, messages: ['Unauthorized'], data: {} });
    return;
  }

  try {
    const photos = request.method === 'DELETE'
      ? { small: null, large: null }
      : request.file && await createAvatar(request.file.buffer);

    if (!photos) {
      response.status(400).json({
        resultCode: 1,
        messages: ['Provide one valid JPEG, PNG or WebP image up to 32 megapixels'],
        data: {},
      });
      return;
    }

    await updateProfilePhotos(request.user.userId, photos);
    response.status(200).json({ resultCode: 0, messages: [], data: { photos } });
  } catch (error) {
    next(error);
  }
};

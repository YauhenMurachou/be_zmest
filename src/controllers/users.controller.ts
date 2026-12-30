import { Response } from 'express';
import { listUsers } from '../services/user.service';
import { AuthenticatedRequest } from '../types/request.types';

const parseFriendFilter = (value: unknown): boolean | undefined => {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }

  if (value === 'true' || value === true) {
    return true;
  }

  if (value === 'false' || value === false) {
    return false;
  }

  return undefined;
};

export const getUsers = async (
  request: AuthenticatedRequest,
  response: Response,
): Promise<void> => {
  const pageParam = request.query.page;
  const countParam = request.query.count;
  const termParam = request.query.term;
  const friendParam = request.query.friend ?? request.query.followed;

  const page = pageParam ? Number(pageParam) : 1;
  const count = countParam ? Number(countParam) : 10;
  const term =
    typeof termParam === 'string' && termParam.trim().length > 0
      ? termParam
      : undefined;

  const safePage = !Number.isSafeInteger(page) || page < 1 || page > 2147483647 ? 1 : page;
  const safeCount = !Number.isSafeInteger(count) || count < 1 ? 10 : Math.min(count, 100);
  const friendFilter = parseFriendFilter(friendParam);

  const viewerId = request.user ? request.user.userId : null;

  const { items, totalCount } = await listUsers(
    safePage,
    safeCount,
    term,
    viewerId,
    friendFilter,
  );

  response.status(200).json({
    items,
    totalCount,
    error: null,
  });
};

import { NextFunction, Response } from 'express';
import { isValidId } from '../utils/validation.util';
import { AuthenticatedRequest } from '../types/request.types';
import {
  createPost,
  findPostByIdWithAuthor,
  findAllPosts,
  findPostsByAuthorId,
  updatePost,
  deletePost,
} from '../services/post.service';
import { PostCreateInput, PostUpdateInput } from '../types/post.types';

export const createPostHandler = async (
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
    const input: PostCreateInput = request.body;
    const post = await createPost(input, request.user.userId);
    const postWithAuthor = await findPostByIdWithAuthor(post.id);

    if (!postWithAuthor) {
      response.status(500).json({
        resultCode: 1,
        messages: ['Failed to retrieve created post'],
        data: {},
      });
      return;
    }

    response.status(201).json({
      resultCode: 0,
      messages: [],
      data: { post: postWithAuthor },
    });
  } catch (error) {
    next(error);
  }
};

export const getPostById = async (
  request: AuthenticatedRequest,
  response: Response
): Promise<void> => {
  const postId = Number(request.params.id);

  if (!isValidId(postId)) {
    response.status(400).json({
      resultCode: 1,
      messages: ['Invalid post ID'],
      data: {},
    });
    return;
  }

  const post = await findPostByIdWithAuthor(postId);

  if (!post) {
    response.status(404).json({
      resultCode: 1,
      messages: ['Post not found'],
      data: {},
    });
    return;
  }

  response.status(200).json({
    resultCode: 0,
    messages: [],
    data: { post },
  });
};

export const getAllPosts = async (
  request: AuthenticatedRequest,
  response: Response
): Promise<void> => {
  const limit = request.query.limit ? Number(request.query.limit) : 50;
  const offset = request.query.offset ? Number(request.query.offset) : 0;

  const validLimit = !Number.isSafeInteger(limit) || limit < 1 ? 50 : Math.min(limit, 100);
  const validOffset = !Number.isSafeInteger(offset) || offset < 0 ? 0 : offset;

  const posts = await findAllPosts(validLimit, validOffset);
  response.status(200).json({
    resultCode: 0,
    messages: [],
    data: { posts, limit: validLimit, offset: validOffset },
  });
};

export const getPostsByAuthor = async (
  request: AuthenticatedRequest,
  response: Response
): Promise<void> => {
  const authorId = Number(request.params.authorId);

  if (!isValidId(authorId)) {
    response.status(400).json({
      resultCode: 1,
      messages: ['Invalid author ID'],
      data: {},
    });
    return;
  }

  const limit = request.query.limit ? Number(request.query.limit) : 50;
  const offset = request.query.offset ? Number(request.query.offset) : 0;

  const validLimit = !Number.isSafeInteger(limit) || limit < 1 ? 50 : Math.min(limit, 100);
  const validOffset = !Number.isSafeInteger(offset) || offset < 0 ? 0 : offset;

  const posts = await findPostsByAuthorId(authorId, validLimit, validOffset);
  response.status(200).json({
    resultCode: 0,
    messages: [],
    data: { posts, limit: validLimit, offset: validOffset },
  });
};

export const updatePostHandler = async (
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
    const postId = Number(request.params.id);

    if (!isValidId(postId)) {
      response.status(400).json({
        resultCode: 1,
        messages: ['Invalid post ID'],
        data: {},
      });
      return;
    }

    const input: PostUpdateInput = request.body;
    const post = await updatePost(postId, input, request.user.userId);
    const postWithAuthor = await findPostByIdWithAuthor(post.id);

    if (!postWithAuthor) {
      response.status(500).json({
        resultCode: 1,
        messages: ['Failed to retrieve updated post'],
        data: {},
      });
      return;
    }

    response.status(200).json({
      resultCode: 0,
      messages: [],
      data: { post: postWithAuthor },
    });
  } catch (error) {
    next(error);
  }
};

export const deletePostHandler = async (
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
    const postId = Number(request.params.id);

    if (!isValidId(postId)) {
      response.status(400).json({
        resultCode: 1,
        messages: ['Invalid post ID'],
        data: {},
      });
      return;
    }

    await deletePost(postId, request.user.userId);
    response.status(200).json({
      resultCode: 0,
      messages: [],
      data: {},
    });
  } catch (error) {
    next(error);
  }
};


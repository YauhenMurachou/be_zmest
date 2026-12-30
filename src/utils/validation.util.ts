import { z } from 'zod';

const text = () => z.string().refine(value => !value.includes('\0'), 'Invalid text');

export const emailSchema = z.email('Invalid email format').max(255);
export const passwordSchema = z.string().min(6, 'Password must be at least 6 characters')
  .refine(value => Buffer.byteLength(value, 'utf8') <= 72, 'Password must be at most 72 bytes');
export const usernameSchema = text().trim().min(3, 'Username must be at least 3 characters').max(100, 'Username must be at most 100 characters');
const titleSchema = text().trim().min(1, 'Title is required').max(255, 'Title must be at most 255 characters');
const contentSchema = text().trim().min(1, 'Content is required');

export const registerSchema = z.object({
  email: emailSchema,
  username: usernameSchema,
  password: passwordSchema,
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Password is required'),
});

export const postCreateSchema = z.object({
  title: titleSchema,
  content: contentSchema,
});

export const postUpdateSchema = postCreateSchema.partial().refine(
  data => data.title !== undefined || data.content !== undefined,
  { message: 'At least one field (title or content) must be provided' },
);

const contact = text().trim().max(2048).nullable().default(null);
export const profileSchema = z.object({
  fullName: usernameSchema,
  aboutMe: text().trim().max(25).nullable().default(''),
  lookingForAJob: z.boolean().default(false),
  lookingForAJobDescription: text().trim().max(25).nullable().default(''),
  contacts: z.object({
    github: contact, facebook: contact, instagram: contact, mainLink: contact,
    twitter: contact, vk: contact, website: contact, youtube: contact,
  }).prefault({}),
});

export const chatMessageSchema = z.object({
  message: text().trim().min(1).max(2000),
});

export const isValidId = (id: number) => Number.isInteger(id) && id > 0 && id <= 2147483647;

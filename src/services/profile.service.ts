import { pool } from '../database/connection';
import { Profile, ProfileContacts, ProfileUpdateInput } from '../types/profile.types';

const defaultContacts: ProfileContacts = {
  facebook: null,
  github: null,
  instagram: null,
  mainLink: null,
  twitter: null,
  vk: null,
  website: null,
  youtube: null,
};

const mapRowToProfile = (row: Record<string, unknown>): Profile => {
  // Older clients could save non-string values in the contacts JSON.
  const contacts = { ...defaultContacts };
  if (row.contacts && typeof row.contacts === 'object') {
    for (const [key, value] of Object.entries(row.contacts)) {
      if (Object.hasOwn(defaultContacts, key) && typeof value === 'string') {
        Object.assign(contacts, { [key]: value });
      }
    }
  }

  return {
    userId: Number(row.user_id),
    aboutMe: (row.about_me as string | null) ?? null,
    contacts,
    lookingForAJob: Boolean(row.looking_for_a_job),
    lookingForAJobDescription:
      (row.looking_for_a_job_description as string | null) ?? null,
    fullName: String(row.full_name ?? ''),
    status: String(row.status ?? ''),
    photos: {
      small: (row.photo_small_url as string | null) ?? null,
      large: (row.photo_large_url as string | null) ?? null,
    },
  };
};

export const getProfileByUserId = async (userId: number): Promise<Profile | null> => {
  const result = await pool.query(
    `
      SELECT
        u.id AS user_id,
        COALESCE(p.about_me, '') AS about_me,
        COALESCE(p.contacts, '{}'::jsonb) AS contacts,
        COALESCE(p.looking_for_a_job, FALSE) AS looking_for_a_job,
        COALESCE(p.looking_for_a_job_description, '') AS looking_for_a_job_description,
        COALESCE(NULLIF(p.full_name, ''), u.username) AS full_name,
        COALESCE(p.status, '') AS status,
        COALESCE(p.photo_small_url, NULL) AS photo_small_url,
        COALESCE(p.photo_large_url, NULL) AS photo_large_url
      FROM users u
      LEFT JOIN profiles p ON p.user_id = u.id
      WHERE u.id = $1
    `,
    [userId],
  );

  if (result.rows.length === 0) {
    return null;
  }

  return mapRowToProfile(result.rows[0]);
};

export const updateProfile = async (
  userId: number,
  input: ProfileUpdateInput,
): Promise<void> => {
  const contactsJson = {
    ...defaultContacts,
    ...input.contacts,
  };

  const result = await pool.query(
    `
      WITH updated_user AS (
        UPDATE users
        SET username = $6
        WHERE id = $1
        RETURNING id, username
      )
      INSERT INTO profiles (user_id, about_me, contacts, looking_for_a_job,
                            looking_for_a_job_description, full_name)
      SELECT id, $2, $3, $4, $5, username FROM updated_user
      ON CONFLICT (user_id)
      DO UPDATE SET
        about_me = EXCLUDED.about_me,
        contacts = EXCLUDED.contacts,
        looking_for_a_job = EXCLUDED.looking_for_a_job,
        looking_for_a_job_description = EXCLUDED.looking_for_a_job_description,
        full_name = EXCLUDED.full_name
    `,
    [
      userId,
      input.aboutMe,
      contactsJson,
      input.lookingForAJob,
      input.lookingForAJobDescription,
      input.fullName,
    ],
  );

  if (result.rowCount === 0) {
    throw new Error('User not found');
  }
};

export const getStatusByUserId = async (userId: number): Promise<string> => {
  const result = await pool.query(
    `
      SELECT COALESCE(p.status, '') AS status
      FROM users u
      LEFT JOIN profiles p ON p.user_id = u.id
      WHERE u.id = $1
    `,
    [userId],
  );

  if (result.rows.length === 0) {
    return '';
  }

  return String(result.rows[0].status ?? '');
};

export const updateStatus = async (
  userId: number,
  status: string,
): Promise<void> => {
  const result = await pool.query(
    `
      INSERT INTO profiles (user_id, status, full_name)
      SELECT $1, $2, u.username
      FROM users u
      WHERE u.id = $1
      ON CONFLICT (user_id)
      DO UPDATE SET status = EXCLUDED.status
    `,
    [userId, status],
  );
  if (result.rowCount !== 1) {
    throw new Error('User not found');
  }
};

export const updateProfilePhotos = async (
  userId: number,
  photos: Profile['photos'],
): Promise<void> => {
  const result = await pool.query(
    `
      INSERT INTO profiles (user_id, full_name, photo_small_url, photo_large_url)
      SELECT id, username, $2, $3 FROM users WHERE id = $1
      ON CONFLICT (user_id) DO UPDATE SET
        photo_small_url = EXCLUDED.photo_small_url,
        photo_large_url = EXCLUDED.photo_large_url
    `,
    [userId, photos.small, photos.large],
  );
  if (result.rowCount !== 1) {
    throw new Error('User not found');
  }
};

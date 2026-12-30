import { pool } from '../database/connection';
import {
  Dialog,
  Message,
  DialogListItem,
  MessageListItem,
  MessageViewedResponse,
  NewMessagesCountItem,
  DEFAULT_PAGE,
  DEFAULT_COUNT,
  MAX_COUNT,
} from '../types/dialog.types';

const toDate = (value: unknown) => value instanceof Date ? value : new Date(String(value));

const mapRowToDialog = (row: Record<string, unknown>): Dialog => ({
  id: Number(row.id),
  userOneId: Number(row.user_one_id),
  userTwoId: Number(row.user_two_id),
  createdAt: toDate(row.created_at),
  updatedAt: toDate(row.updated_at),
});

const mapRowToMessage = (row: Record<string, unknown>): Message => ({
  id: Number(row.id),
  dialogId: Number(row.dialog_id),
  senderId: Number(row.sender_id),
  recipientId: Number(row.recipient_id),
  body: String(row.body),
  addedAt: toDate(row.added_at),
  viewed: Boolean(row.viewed),
  spam: Boolean(row.spam),
  deletedBySender: Boolean(row.deleted_by_sender),
  deletedByRecipient: Boolean(row.deleted_by_recipient),
});

// Keep the order of historical pairs. New pairs use a consistent order so
// simultaneous first messages share the same unique constraint.
const upsertDialog = `
  WITH existing AS (
    SELECT user_one_id, user_two_id FROM dialogs
    WHERE (user_one_id = $1 AND user_two_id = $2)
       OR (user_one_id = $2 AND user_two_id = $1)
    ORDER BY id LIMIT 1
  )
  INSERT INTO dialogs (user_one_id, user_two_id)
  SELECT COALESCE((SELECT user_one_id FROM existing), LEAST($1, $2)),
         COALESCE((SELECT user_two_id FROM existing), GREATEST($1, $2))
  WHERE EXISTS (SELECT 1 FROM existing)
     OR EXISTS (SELECT 1 FROM follows WHERE follower_id = $1 AND following_id = $2)
  ON CONFLICT (user_one_id, user_two_id) DO UPDATE SET updated_at = CURRENT_TIMESTAMP
  RETURNING id, user_one_id, user_two_id, created_at, updated_at
`;

export const getOrCreateDialog = async (userId: number, currentUserId: number): Promise<Dialog> => {
  const result = await pool.query(upsertDialog, [currentUserId, userId]);
  if (!result.rows[0]) {
    throw new Error('Follow this person to start a conversation');
  }
  return mapRowToDialog(result.rows[0]);
};

// Get all dialogs for a user
export const getAllDialogs = async (userId: number): Promise<{ items: DialogListItem[]; totalCount: number }> => {
  // Get dialogs with last message and unread count
  const result = await pool.query(
    `SELECT
       d.id,
       d.user_one_id,
       d.user_two_id,
       d.updated_at,
       COALESCE(m.body, '') AS last_message,
       m.added_at AS last_message_added_at,
       u.username,
       p.photo_small_url,
       p.photo_large_url,
       (SELECT COUNT(*) FROM messages m2
        WHERE m2.dialog_id = d.id
          AND m2.recipient_id = $1
          AND m2.viewed = FALSE
          AND m2.deleted_by_recipient = FALSE
          AND m2.spam = FALSE) AS new_messages
     FROM dialogs d
     LEFT JOIN LATERAL (
       SELECT m.id, m.body, m.added_at
       FROM messages m
       WHERE m.dialog_id = d.id
         AND ((m.sender_id = $1 AND m.deleted_by_sender = FALSE)
              OR (m.recipient_id = $1 AND m.deleted_by_recipient = FALSE))
         AND (m.sender_id = $1 OR m.spam = FALSE)
       ORDER BY m.added_at DESC, m.id DESC
       LIMIT 1
     ) m ON TRUE
     JOIN users u ON u.id = CASE
       WHEN d.user_one_id = $1 THEN d.user_two_id
       ELSE d.user_one_id
     END
     LEFT JOIN profiles p ON p.user_id = u.id
     WHERE d.user_one_id = $1 OR d.user_two_id = $1
     ORDER BY d.updated_at DESC`,
    [userId]
  );

  const items: DialogListItem[] = result.rows.map((row) => {
    const companionId = row.user_one_id === userId ? row.user_two_id : row.user_one_id;
    return {
      id: Number(row.id),
      userId: companionId,
      userName: String(row.username),
      lastMessage: row.last_message_added_at ? String(row.last_message) : null,
      lastMessageAddedAt: row.last_message_added_at ? toDate(row.last_message_added_at) : null,
      newMessages: Number(row.new_messages ?? 0),
      photos: {
        small: row.photo_small_url as string | null,
        large: row.photo_large_url as string | null,
      },
    };
  });

  return { items, totalCount: items.length };
};

// Get messages for a dialog
export const getMessages = async (
  userId: number,
  recipientId: number,
  page: number = DEFAULT_PAGE,
  count: number = DEFAULT_COUNT
): Promise<{ items: MessageListItem[]; totalCount: number }> => {
  // First find the dialog
  const dialogResult = await pool.query(
    `SELECT id FROM dialogs
     WHERE (user_one_id = $1 AND user_two_id = $2)
        OR (user_one_id = $2 AND user_two_id = $1)`,
    [userId, recipientId]
  );

  if (dialogResult.rows.length === 0) {
    return { items: [], totalCount: 0 };
  }

  const dialogId = dialogResult.rows[0].id;
  const limit = Math.min(count, MAX_COUNT);
  const offset = (page - 1) * limit;

  // Get total count
  const countResult = await pool.query(
    `SELECT COUNT(*) AS total
     FROM messages
     WHERE dialog_id = $1
       AND ((sender_id = $2 AND deleted_by_sender = FALSE)
            OR (recipient_id = $2 AND deleted_by_recipient = FALSE))
       AND (sender_id = $2 OR spam = FALSE)`,
    [dialogId, userId]
  );
  const totalCount = Number(countResult.rows[0]?.total ?? 0);

  // Get messages
  const result = await pool.query(
    `SELECT id, body, sender_id, recipient_id, added_at, viewed, spam,
            deleted_by_sender, deleted_by_recipient
     FROM messages
     WHERE dialog_id = $1
       AND ((sender_id = $2 AND deleted_by_sender = FALSE)
            OR (recipient_id = $2 AND deleted_by_recipient = FALSE))
       AND (sender_id = $2 OR spam = FALSE)
     ORDER BY added_at DESC, id DESC
     LIMIT $3 OFFSET $4`,
    [dialogId, userId, limit, offset]
  );

  const items: MessageListItem[] = result.rows.map((row) => ({
    id: Number(row.id),
    body: String(row.body),
    senderId: Number(row.sender_id),
    recipientId: Number(row.recipient_id),
    addedAt: toDate(row.added_at),
    viewed: Boolean(row.viewed),
    spam: false,
    deletedBy: row.sender_id === userId ? Boolean(row.deleted_by_sender) : Boolean(row.deleted_by_recipient),
  }));

  // Opening the latest page reads through the newest row actually fetched.
  // Never acknowledge messages that arrived after the SELECT or during pagination.
  const newest = items[0];
  if (page === DEFAULT_PAGE && newest) {
    await pool.query(
      `UPDATE messages SET viewed = TRUE
       WHERE dialog_id = $1 AND recipient_id = $2 AND id <= $3
         AND viewed = FALSE AND spam = FALSE AND deleted_by_recipient = FALSE`,
      [dialogId, userId, newest.id]
    );
  }

  return { items: items.reverse(), totalCount };
};

// Send a message
export const sendMessage = async (senderId: number, recipientId: number, body: string): Promise<Message> => {
  const result = await pool.query(
    `WITH thread AS (${upsertDialog})
     INSERT INTO messages (dialog_id, sender_id, recipient_id, body)
     SELECT id, $1, $2, $3 FROM thread
     RETURNING id, dialog_id, sender_id, recipient_id, body, added_at, viewed, spam,
               deleted_by_sender, deleted_by_recipient`,
    [senderId, recipientId, body]
  );
  if (!result.rows[0]) {
    throw new Error('Follow this person to start a conversation');
  }
  return mapRowToMessage(result.rows[0]);
};

// Get message viewed status
export const getMessageViewedStatus = async (messageId: number, userId: number): Promise<MessageViewedResponse | null> => {
  const result = await pool.query(
    `SELECT id, viewed
     FROM messages
     WHERE id = $1
       AND (sender_id = $2 OR recipient_id = $2)`,
    [messageId, userId]
  );

  if (result.rows.length === 0) {
    return null;
  }

  return {
    messageId: Number(result.rows[0].id),
    viewed: Boolean(result.rows[0].viewed),
  };
};

// Spam and deletion are private to the participant making the change.
export const markMessageAsSpam = async (messageId: number, userId: number): Promise<boolean> => {
  const result = await pool.query(
    'UPDATE messages SET spam = TRUE WHERE id = $1 AND recipient_id = $2',
    [messageId, userId]
  );
  return result.rowCount === 1;
};

const setDeleted = async (messageId: number, userId: number, deleted: boolean): Promise<boolean> => {
  const result = await pool.query(
    `UPDATE messages
     SET deleted_by_sender = CASE WHEN sender_id = $2 THEN $3 ELSE deleted_by_sender END,
         deleted_by_recipient = CASE WHEN recipient_id = $2 THEN $3 ELSE deleted_by_recipient END,
         spam = CASE WHEN recipient_id = $2 AND NOT $3 THEN FALSE ELSE spam END
     WHERE id = $1 AND (sender_id = $2 OR recipient_id = $2)`,
    [messageId, userId, deleted]
  );
  return result.rowCount === 1;
};

export const deleteMessage = (messageId: number, userId: number) => setDeleted(messageId, userId, true);
export const restoreMessage = (messageId: number, userId: number) => setDeleted(messageId, userId, false);

// Get new messages newer than date
export const getNewMessages = async (
  userId: number,
  recipientId: number,
  newerThen: Date
): Promise<MessageListItem[]> => {
  // Find the dialog
  const dialogResult = await pool.query(
    `SELECT id FROM dialogs
     WHERE (user_one_id = $1 AND user_two_id = $2)
        OR (user_one_id = $2 AND user_two_id = $1)`,
    [userId, recipientId]
  );

  if (dialogResult.rows.length === 0) {
    return [];
  }

  const dialogId = dialogResult.rows[0].id;

  const result = await pool.query(
    `SELECT id, body, sender_id, recipient_id, added_at, viewed, spam,
            deleted_by_sender, deleted_by_recipient
     FROM messages
     WHERE dialog_id = $1
       AND added_at > $2
       AND ((sender_id = $3 AND deleted_by_sender = FALSE)
            OR (recipient_id = $3 AND deleted_by_recipient = FALSE))
       AND (sender_id = $3 OR spam = FALSE)
     ORDER BY added_at ASC, id ASC`,
    [dialogId, newerThen, userId]
  );

  return result.rows.map((row) => ({
    id: Number(row.id),
    body: String(row.body),
    senderId: Number(row.sender_id),
    recipientId: Number(row.recipient_id),
    addedAt: toDate(row.added_at),
    viewed: Boolean(row.viewed),
    spam: false,
    deletedBy: row.sender_id === userId ? Boolean(row.deleted_by_sender) : Boolean(row.deleted_by_recipient),
  }));
};

// Get count of new messages from all dialogs
export const getNewMessagesCount = async (userId: number): Promise<NewMessagesCountItem[]> => {
  const result = await pool.query(
    `SELECT
       sender_id AS companion_id,
       COUNT(*) AS new_messages
     FROM messages
     WHERE recipient_id = $1
       AND viewed = FALSE
       AND deleted_by_recipient = FALSE
       AND spam = FALSE
     GROUP BY companion_id`,
    [userId]
  );

  return result.rows.map((row) => ({
    userId: Number(row.companion_id),
    newMessages: Number(row.new_messages),
  }));
};


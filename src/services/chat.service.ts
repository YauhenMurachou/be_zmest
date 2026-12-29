import { randomUUID } from 'node:crypto';
import { pool } from '../database/connection';

export type ChatMessage = {
  id: number;
  userId: number;
  userName: string;
  photo: string | null;
  message: string;
  createdAt: Date;
};

export const chatHistoryLimit = 100;
type ChatTicket = { userId: number; expiresAt: number; redeemBy: number };
const ticketLifetime = 30_000;
const tickets = new Map<string, ChatTicket>();
const subscribers = new Set<(message: ChatMessage) => void>();

// A ticket grants read access only. The API bearer token stays on HTTP requests.
export const issueChatTicket = (userId: number, expiresAt: number): string => {
  const ticket = randomUUID();
  tickets.set(ticket, { userId, expiresAt, redeemBy: Date.now() + ticketLifetime });
  setTimeout(() => tickets.delete(ticket), ticketLifetime).unref();
  return ticket;
};

export const consumeChatTicket = (ticket: string): ChatTicket | undefined => {
  const grant = tickets.get(ticket);
  tickets.delete(ticket);
  if (!grant || Math.min(grant.redeemBy, grant.expiresAt) <= Date.now()) {
    return;
  }
  return grant;
};

export const subscribeToChat = (listener: (message: ChatMessage) => void) => {
  subscribers.add(listener);
  return () => subscribers.delete(listener);
};

const selectMessages = `
  SELECT m.id, m.author_id AS "userId", u.username AS "userName",
         p.photo_small_url AS photo, m.body AS message, m.created_at AS "createdAt"
  FROM messages_to_show m
  JOIN users u ON u.id = m.author_id
  LEFT JOIN profiles p ON p.user_id = m.author_id
  ORDER BY m.id
`;

export const getChatHistory = async (): Promise<ChatMessage[]> => {
  const result = await pool.query<ChatMessage>(`
    WITH messages_to_show AS (
      SELECT id, author_id, body, created_at FROM chat_messages ORDER BY id DESC LIMIT $1
    )
    ${selectMessages}
  `, [chatHistoryLimit]);
  return result.rows;
};

export const postChatMessage = async (userId: number, body: string): Promise<ChatMessage> => {
  const result = await pool.query<ChatMessage>(
    `WITH messages_to_show AS (
       INSERT INTO chat_messages (author_id, body) VALUES ($1, $2)
       RETURNING id, author_id, body, created_at
     )
     ${selectMessages}`,
    [userId, body],
  );
  const message = result.rows[0];
  if (!message) {
    throw new Error('Chat message was not saved');
  }

  for (const listener of subscribers) {
    listener(message);
  }
  return message;
};

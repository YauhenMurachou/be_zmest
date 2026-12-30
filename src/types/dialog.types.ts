// Database types
export type Dialog = {
  id: number;
  userOneId: number;
  userTwoId: number;
  createdAt: Date;
  updatedAt: Date;
};

export type Message = {
  id: number;
  dialogId: number;
  senderId: number;
  recipientId: number;
  body: string;
  addedAt: Date;
  viewed: boolean;
  spam: boolean;
  deletedBySender: boolean;
  deletedByRecipient: boolean;
};

// Response types
export type DialogListItem = {
  id: number;
  userId: number;
  userName: string;
  lastMessage: string | null;
  lastMessageAddedAt: Date | null;
  newMessages: number;
  photos: {
    small: string | null;
    large: string | null;
  };
};

export type MessageListItem = {
  id: number;
  body: string;
  senderId: number;
  recipientId: number;
  addedAt: Date;
  viewed: boolean;
  spam: boolean;
  deletedBy: boolean;
};

export type MessageViewedResponse = {
  messageId: number;
  viewed: boolean;
};

export type NewMessagesCountItem = {
  userId: number;
  newMessages: number;
};

// Constants
export const DEFAULT_PAGE = 1;
export const DEFAULT_COUNT = 10;
export const MAX_COUNT = 100;


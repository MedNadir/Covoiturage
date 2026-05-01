import { apiRequest } from './client';

export interface MessageThread {
  reservationId: string;
  tripId: string;
  tripLabel: string;
  otherUser: {
    id: string;
    name: string;
    email: string;
  };
  lastMessage: {
    id: string;
    content: string;
    createdAt: string;
    isMine: boolean;
  } | null;
}

export interface ConversationMessage {
  id: string;
  content: string;
  createdAt: string;
  sender: {
    id: string;
    name: string;
    email: string;
  };
  isMine: boolean;
}

export interface ConversationResponse {
  reservationId: string;
  tripId: string;
  tripLabel: string;
  otherUser: {
    id: string;
    name: string;
    email: string;
  };
  messages: ConversationMessage[];
}

export const messagesApi = {
  getThreads() {
    return apiRequest<MessageThread[]>('/messages/threads');
  },

  getConversation(reservationId: string) {
    return apiRequest<ConversationResponse>(`/messages/${reservationId}`);
  },

  sendMessage(reservationId: string, content: string) {
    return apiRequest<ConversationMessage>(`/messages/${reservationId}`, {
      method: 'POST',
      body: { content },
    });
  },
};

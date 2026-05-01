import { FormEvent, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { MessageSquare, Send } from 'lucide-react';
import { io, type Socket } from 'socket.io-client';
import { toast } from 'sonner';
import { Navbar } from './Navbar';
import { PageHeader } from './PageHeader';
import { Card } from './ui/card';
import { Button } from './ui/button';
import {
  messagesApi,
  type ConversationMessage,
  type ConversationResponse,
  type MessageThread,
} from '../lib/api/messages.api';
import { ApiError, getApiOrigin } from '../lib/api/client';
import { useNotifications } from '../contexts/NotificationContext';

const SOCKET_ACK_TIMEOUT_MS = 8000;
const MESSAGES_NAMESPACE = '/messages';

type SocketAckSuccess<T> = { ok: true; data: T };
type SocketAckError = { ok: false; error: string };
type SocketAck<T> = SocketAckSuccess<T> | SocketAckError;
type IncomingMessagePayload = {
  reservationId: string;
  message: ConversationMessage;
};

function formatTime(iso: string): string {
  return new Date(iso).toLocaleString('fr-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function updateThreadsWithLastMessage(
  previous: MessageThread[],
  reservationId: string,
  message: ConversationMessage,
): MessageThread[] {
  const index = previous.findIndex((thread) => thread.reservationId === reservationId);
  if (index < 0) {
    return previous;
  }

  const next = [...previous];
  const target = next[index];
  const updated: MessageThread = {
    ...target,
    lastMessage: {
      id: message.id,
      content: message.content,
      createdAt: message.createdAt,
      isMine: message.isMine,
    },
  };
  next.splice(index, 1);
  next.unshift(updated);
  return next;
}

export function MessagesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [threads, setThreads] = useState<MessageThread[]>([]);
  const [selectedReservationId, setSelectedReservationId] = useState<string | null>(
    searchParams.get('reservationId'),
  );
  const [conversation, setConversation] = useState<ConversationResponse | null>(null);
  const [isLoadingThreads, setIsLoadingThreads] = useState(true);
  const [isLoadingConversation, setIsLoadingConversation] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isSocketConnected, setIsSocketConnected] = useState(false);
  const [newMessage, setNewMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const messageListRef = useRef<HTMLDivElement | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const activeReservationRef = useRef<string | null>(selectedReservationId);
  const autoReadNotificationIdsRef = useRef<Set<string>>(new Set());
  const { notifications, markAsRead } = useNotifications();

  const isRateLimitError = (err: unknown): boolean => {
    if (err instanceof ApiError && err.status === 429) {
      return true;
    }
    if (err instanceof Error) {
      return /too many requests|trop de requetes/i.test(err.message);
    }
    return false;
  };

  useEffect(() => {
    activeReservationRef.current = selectedReservationId;
  }, [selectedReservationId]);

  useEffect(() => {
    const socket = io(`${getApiOrigin()}${MESSAGES_NAMESPACE}`, {
      withCredentials: true,
      transports: ['websocket', 'polling'],
    });
    socketRef.current = socket;

    const onConnect = () => {
      setIsSocketConnected(true);
    };
    const onDisconnect = () => {
      setIsSocketConnected(false);
    };
    const onIncomingMessage = (payload: IncomingMessagePayload) => {
      if (!payload?.reservationId || !payload?.message) {
        return;
      }

      setThreads((previous) =>
        updateThreadsWithLastMessage(previous, payload.reservationId, payload.message),
      );

      if (activeReservationRef.current !== payload.reservationId) {
        return;
      }

      setConversation((previous) => {
        if (!previous || previous.reservationId !== payload.reservationId) {
          return previous;
        }
        if (previous.messages.some((message) => message.id === payload.message.id)) {
          return previous;
        }
        const normalizedMessage: ConversationMessage = {
          ...payload.message,
          isMine: payload.message.sender.id !== previous.otherUser.id,
        };
        return {
          ...previous,
          messages: [...previous.messages, normalizedMessage],
        };
      });
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('message:new', onIncomingMessage);

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('message:new', onIncomingMessage);
      socket.disconnect();
      socketRef.current = null;
      setIsSocketConnected(false);
    };
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        setIsLoadingThreads(true);
        const nextThreads = await messagesApi.getThreads();
        setThreads(nextThreads);

        const reservationIdFromQuery = searchParams.get('reservationId');
        if (reservationIdFromQuery) {
          setSelectedReservationId(reservationIdFromQuery);
          return;
        }

        if (!selectedReservationId && nextThreads.length > 0) {
          setSelectedReservationId(nextThreads[0].reservationId);
        }
      } catch (err) {
        if (!isRateLimitError(err)) {
          const message = err instanceof Error ? err.message : 'Erreur de chargement des messages';
          setError(message);
        }
      } finally {
        setIsLoadingThreads(false);
      }
    })();
  }, [searchParams]);

  useEffect(() => {
    if (!selectedReservationId) {
      setConversation(null);
      return;
    }

    let mounted = true;
    void (async () => {
      try {
        setIsLoadingConversation(true);
        const details = await messagesApi.getConversation(selectedReservationId);
        if (!mounted) return;
        setConversation(details);
        setError(null);
      } catch (err) {
        if (!mounted) return;
        if (!isRateLimitError(err)) {
          const message = err instanceof Error ? err.message : 'Erreur de chargement de la conversation';
          setError(message);
        }
      } finally {
        if (mounted) {
          setIsLoadingConversation(false);
        }
      }
    })();

    return () => {
      mounted = false;
    };
  }, [selectedReservationId]);

  useEffect(() => {
    const socket = socketRef.current;
    if (!socket || !isSocketConnected || !selectedReservationId) {
      return;
    }

    socket.emit(
      'conversation:join',
      { reservationId: selectedReservationId },
      (ack?: SocketAck<{ reservationId: string }>) => {
        if (ack && !ack.ok) {
          console.warn('Join conversation failed:', ack.error);
        }
      },
    );

    return () => {
      socket.emit('conversation:leave', { reservationId: selectedReservationId });
    };
  }, [isSocketConnected, selectedReservationId]);

  useEffect(() => {
    if (!messageListRef.current) return;
    messageListRef.current.scrollTop = messageListRef.current.scrollHeight;
  }, [conversation?.messages.length]);

  useEffect(() => {
    const unreadMessageNotifications = notifications.filter(
      (notification) =>
        !notification.read &&
        notification.type === 'message' &&
        !autoReadNotificationIdsRef.current.has(notification.id),
    );

    if (unreadMessageNotifications.length === 0) {
      return;
    }

    unreadMessageNotifications.forEach((notification) => {
      autoReadNotificationIdsRef.current.add(notification.id);
      void markAsRead(notification.id);
    });
  }, [notifications, markAsRead]);

  const handleThreadSelect = (reservationId: string) => {
    setSelectedReservationId(reservationId);
    const next = new URLSearchParams(searchParams);
    next.set('reservationId', reservationId);
    setSearchParams(next);

    const unreadMessageNotificationsForThread = notifications.filter(
      (notification) =>
        !notification.read &&
        notification.type === 'message' &&
        notification.actionUrl?.includes(`/messages?reservationId=${reservationId}`),
    );

    if (unreadMessageNotificationsForThread.length > 0) {
      void Promise.all(
        unreadMessageNotificationsForThread.map((notification) =>
          markAsRead(notification.id),
        ),
      );
    }
  };

  const handleSend = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedReservationId || !newMessage.trim() || isSending) return;

    const content = newMessage.trim();

    try {
      setIsSending(true);
      let sentMessage: ConversationMessage;

      const socket = socketRef.current;
      if (socket && socket.connected) {
        sentMessage = await new Promise<ConversationMessage>((resolve, reject) => {
          socket
            .timeout(SOCKET_ACK_TIMEOUT_MS)
            .emit(
              'message:send',
              { reservationId: selectedReservationId, content },
              (err: Error | null, ack?: SocketAck<ConversationMessage>) => {
                if (err) {
                  reject(new Error("Le serveur n'a pas repondu a temps"));
                  return;
                }
                if (!ack) {
                  reject(new Error('Reponse serveur invalide'));
                  return;
                }
                if (!ack.ok) {
                  reject(new Error(ack.error || "Erreur lors de l'envoi"));
                  return;
                }
                resolve(ack.data);
              },
            );
        });
      } else {
        sentMessage = await messagesApi.sendMessage(selectedReservationId, content);
      }

      setNewMessage('');
      setConversation((previous) => {
        if (!previous || previous.reservationId !== selectedReservationId) {
          return previous;
        }
        if (previous.messages.some((message) => message.id === sentMessage.id)) {
          return previous;
        }
        return {
          ...previous,
          messages: [...previous.messages, sentMessage],
        };
      });
      setThreads((previous) =>
        updateThreadsWithLastMessage(previous, selectedReservationId, sentMessage),
      );
      setError(null);
    } catch (err) {
      if (isRateLimitError(err)) {
        toast.error('Trop de requetes. Reessayez dans quelques secondes.');
      } else {
        const message = err instanceof Error ? err.message : "Erreur lors de l'envoi";
        setError(message);
      }
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <Navbar onPublishRide={() => {}} />

      <div className="max-w-7xl mx-auto px-4 py-6 sm:py-8">
        <PageHeader
          title="Messagerie"
          subtitle="Consultez et gerez vos conversations"
          action={(
            <Link to="/notifications" className="text-sm text-white/90 hover:text-white">
              Voir notifications
            </Link>
          )}
        />

        {error && (
          <Card className="mb-4 border-red-200 p-3 text-red-700">
            {error}
          </Card>
        )}

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[320px_1fr]">
          <Card className="p-3">
            <h2 className="mb-2 text-sm font-medium text-muted-foreground">Conversations</h2>
            <div className="space-y-2">
              {isLoadingThreads ? (
                <p className="text-sm text-muted-foreground">Chargement...</p>
              ) : threads.length === 0 ? (
                <p className="text-sm text-muted-foreground">Aucune conversation disponible.</p>
              ) : (
                threads.map((thread) => (
                  <button
                    key={thread.reservationId}
                    type="button"
                    onClick={() => handleThreadSelect(thread.reservationId)}
                    className={`w-full rounded-lg border p-3 text-left transition-colors ${
                      selectedReservationId === thread.reservationId
                        ? 'border-green-600 bg-green-50 dark:bg-green-950/20'
                        : 'border-border hover:bg-muted/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-medium text-foreground">{thread.otherUser.name}</p>
                      {(() => {
                        const unreadForThread = notifications.filter(
                          (notification) =>
                            !notification.read &&
                            notification.type === 'message' &&
                            notification.actionUrl?.includes(
                              `/messages?reservationId=${thread.reservationId}`,
                            ),
                        ).length;

                        if (unreadForThread <= 0) {
                          return null;
                        }

                        return (
                          <span className="min-w-5 h-5 px-1 bg-red-600 text-white text-xs font-semibold rounded-full flex items-center justify-center leading-none">
                            {unreadForThread > 99 ? '99+' : unreadForThread}
                          </span>
                        );
                      })()}
                    </div>
                    <p className="text-xs text-muted-foreground">{thread.tripLabel}</p>
                    <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">
                      {thread.lastMessage?.content ?? 'Aucun message'}
                    </p>
                  </button>
                ))
              )}
            </div>
          </Card>

          <Card className="flex min-h-[500px] flex-col p-0">
            {!selectedReservationId ? (
              <div className="flex h-full flex-col items-center justify-center gap-2 text-muted-foreground">
                <MessageSquare className="h-8 w-8" />
                <p>Selectionnez une conversation.</p>
              </div>
            ) : isLoadingConversation ? (
              <div className="p-4 text-sm text-muted-foreground">Chargement de la conversation...</div>
            ) : !conversation ? (
              <div className="p-4 text-sm text-muted-foreground">Conversation introuvable.</div>
            ) : (
              <>
                <div className="border-b border-border px-4 py-3">
                  <p className="text-sm font-semibold text-foreground">{conversation.otherUser.name}</p>
                  <p className="text-xs text-muted-foreground">{conversation.tripLabel}</p>
                </div>

                <div ref={messageListRef} className="flex-1 space-y-3 overflow-y-auto p-4">
                  {conversation.messages.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Aucun message. Commencez la discussion.</p>
                  ) : (
                    conversation.messages.map((message) => (
                      <div
                        key={message.id}
                        className={`max-w-[80%] rounded-xl px-3 py-2 text-sm ${
                          message.isMine
                            ? 'ml-auto bg-green-600 text-white'
                            : 'bg-muted text-foreground'
                        }`}
                      >
                        <p>{message.content}</p>
                        <p className={`mt-1 text-[11px] ${message.isMine ? 'text-green-100' : 'text-muted-foreground'}`}>
                          {formatTime(message.createdAt)}
                        </p>
                      </div>
                    ))
                  )}
                </div>

                <form onSubmit={handleSend} className="border-t border-border p-3">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newMessage}
                      onChange={(event) => setNewMessage(event.target.value)}
                      placeholder="Ecrire un message..."
                      className="h-10 flex-1 rounded-md border border-input bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-green-600"
                    />
                    <Button
                      type="submit"
                      disabled={isSending || !newMessage.trim()}
                      className="bg-green-600 hover:bg-green-700"
                    >
                      <Send className="mr-2 h-4 w-4" />
                      Envoyer
                    </Button>
                  </div>
                </form>
              </>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

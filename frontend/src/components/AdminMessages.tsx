import { useEffect, useState } from 'react';
import { MessageSquare, RefreshCw } from 'lucide-react';
import { AdminLayout } from './AdminLayout';
import { Card } from './ui/card';
import { Button } from './ui/button';
import {
  adminApi,
  type AdminMessageConversationDetails,
  type AdminMessageConversationListItem,
} from '../lib/api/admin.api';
import { ApiError } from '../lib/api/client';

export default function AdminMessages() {
  const [conversations, setConversations] = useState<AdminMessageConversationListItem[]>([]);
  const [selectedConversation, setSelectedConversation] =
    useState<AdminMessageConversationDetails | null>(null);
  const [isLoadingList, setIsLoadingList] = useState(true);
  const [isLoadingDetails, setIsLoadingDetails] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadConversations = async () => {
    setIsLoadingList(true);
    setErrorMessage(null);
    try {
      const data = await adminApi.listMessageConversations();
      setConversations(data);
      if (data.length > 0) {
        await loadConversationDetails(data[0].id);
      } else {
        setSelectedConversation(null);
      }
    } catch (error) {
      setErrorMessage(
        error instanceof ApiError
          ? error.message
          : 'Impossible de charger les conversations admin.',
      );
    } finally {
      setIsLoadingList(false);
    }
  };

  const loadConversationDetails = async (conversationId: string) => {
    setIsLoadingDetails(true);
    try {
      const data = await adminApi.getMessageConversationById(conversationId);
      setSelectedConversation(data);
    } catch (error) {
      setErrorMessage(
        error instanceof ApiError
          ? error.message
          : 'Impossible de charger le detail de la conversation.',
      );
    } finally {
      setIsLoadingDetails(false);
    }
  };

  useEffect(() => {
    void loadConversations();
  }, []);

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-3xl font-bold text-foreground">Messages</h1>
            <p className="text-muted-foreground">Lecture support des conversations liees aux reservations.</p>
          </div>
          <Button variant="outline" size="sm" onClick={() => void loadConversations()}>
            <RefreshCw className="mr-2 h-4 w-4" />
            Recharger
          </Button>
        </div>

        {errorMessage && <Card className="p-4 text-red-600">{errorMessage}</Card>}

        <div className="grid gap-4 lg:grid-cols-[360px_1fr]">
          <Card className="p-2">
            {isLoadingList ? (
              <p className="p-3 text-sm text-muted-foreground">Chargement des conversations...</p>
            ) : conversations.length === 0 ? (
              <p className="p-3 text-sm text-muted-foreground">Aucune conversation trouvee.</p>
            ) : (
              <ul className="space-y-1">
                {conversations.map((conversation) => (
                  <li key={conversation.id}>
                    <button
                      type="button"
                      className={`w-full rounded-md px-3 py-2 text-left text-sm hover:bg-muted ${
                        selectedConversation?.id === conversation.id ? 'bg-muted' : ''
                      }`}
                      onClick={() => void loadConversationDetails(conversation.id)}
                    >
                      <p className="font-medium inline-flex items-center gap-1">
                        <MessageSquare className="h-4 w-4 text-muted-foreground" />
                        {conversation.status}
                      </p>
                      <p className="text-xs text-muted-foreground">Reservation: {conversation.reservationId}</p>
                      <p className="text-xs text-muted-foreground">
                        Derniere activite: {new Date(conversation.updatedAt).toLocaleString('fr-CA')}
                      </p>
                      {conversation.lastMessage ? (
                        <p className="mt-1 truncate text-xs text-muted-foreground">
                          {conversation.lastMessage.content}
                        </p>
                      ) : null}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="p-4">
            {isLoadingDetails && (
              <p className="text-sm text-muted-foreground">Chargement du detail conversation...</p>
            )}

            {!isLoadingDetails && !selectedConversation && (
              <p className="text-sm text-muted-foreground">Selectionnez une conversation.</p>
            )}

            {!isLoadingDetails && selectedConversation && (
              <div className="space-y-4">
                <div className="space-y-1 text-sm">
                  <p>
                    <span className="font-medium">Conversation:</span> {selectedConversation.id}
                  </p>
                  <p>
                    <span className="font-medium">Reservation:</span> {selectedConversation.reservationId}
                  </p>
                  <p>
                    <span className="font-medium">Trip:</span> {selectedConversation.tripId}
                  </p>
                  <p>
                    <span className="font-medium">Participants:</span> {selectedConversation.driverId} /{' '}
                    {selectedConversation.passengerId}
                  </p>
                  <p>
                    <span className="font-medium">Statut:</span> {selectedConversation.status}
                  </p>
                </div>

                <div className="space-y-2">
                  {selectedConversation.messages.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Aucun message dans cette conversation.</p>
                  ) : (
                    selectedConversation.messages.map((message) => (
                      <div key={message.id} className="rounded border p-3">
                        <p className="text-xs text-muted-foreground">
                          {new Date(message.createdAt).toLocaleString('fr-CA')} - sender: {message.senderId}
                        </p>
                        <p className="mt-1 text-sm">{message.content}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </Card>
        </div>
      </div>
    </AdminLayout>
  );
}

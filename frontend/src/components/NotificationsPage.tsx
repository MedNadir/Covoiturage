import { useState } from 'react';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { Navbar } from './Navbar';
import {
  Bell,
  Check,
  Trash2,
  MessageSquare,
  Calendar,
  CreditCard,
  Info,
  MapPin,
  Filter,
  ArrowLeft,
  Send,
} from 'lucide-react';
import { useNotifications } from '../contexts/NotificationContext';
import { useNavigate } from 'react-router';
import { PageHeader } from './PageHeader';

export function NotificationsPage() {
  const navigate = useNavigate();
  const { notifications, markAsRead, markAllAsRead, deleteNotification } = useNotifications();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  const notificationsWithoutMessages = notifications.filter(
    (notification) => notification.type !== 'message',
  );

  const filteredNotifications = filter === 'unread' 
    ? notificationsWithoutMessages.filter(n => !n.read)
    : notificationsWithoutMessages;

  const getIcon = (type: string) => {
    switch (type) {
      case 'booking':
        return <MapPin className="w-5 h-5 text-green-600" />;
      case 'proposal':
        return <Send className="w-5 h-5 text-orange-600" />;
      case 'message':
        return <MessageSquare className="w-5 h-5 text-blue-600" />;
      case 'reminder':
        return <Calendar className="w-5 h-5 text-orange-600" />;
      case 'payment':
        return <CreditCard className="w-5 h-5 text-purple-600" />;
      case 'system':
        return <Info className="w-5 h-5 text-gray-600" />;
      default:
        return <Bell className="w-5 h-5 text-gray-600" />;
    }
  };

  const getIconBg = (type: string) => {
    switch (type) {
      case 'booking':
        return 'bg-green-100 dark:bg-green-950/30';
      case 'proposal':
        return 'bg-orange-100 dark:bg-orange-950/30';
      case 'message':
        return 'bg-blue-100 dark:bg-blue-950/30';
      case 'reminder':
        return 'bg-orange-100 dark:bg-orange-950/30';
      case 'payment':
        return 'bg-purple-100 dark:bg-purple-950/30';
      case 'system':
        return 'bg-gray-100 dark:bg-gray-800';
      default:
        return 'bg-gray-100 dark:bg-gray-800';
    }
  };

  const getContactLabel = (notification: { title: string; actionUrl?: string }) => {
    if (!notification.actionUrl?.startsWith('/messages')) {
      return null;
    }

    const lowered = notification.title.toLowerCase();
    if (lowered.includes('nouvelle demande')) {
      return 'Contacter le client';
    }

    if (lowered.includes('demande envoyee')) {
      return 'Contacter le conducteur';
    }

    return 'Ouvrir la messagerie';
  };

  return (
    <div className="min-h-screen bg-background">
      <Navbar onPublishRide={() => {}} />
      
      <div className="max-w-4xl mx-auto px-4 py-6 sm:py-8">
        <PageHeader
          title="Notifications"
          subtitle="Gerez toutes vos notifications en un seul endroit"
        />
        {/* Header */}
        <div className="mb-6">
          <div className="flex items-center gap-3 mb-2">
            <Button
              onClick={() => navigate('/dashboard')}
              variant="ghost"
              size="icon"
            >
              <ArrowLeft className="w-5 h-5" />
            </Button>
            <h1 className="text-foreground">Notifications</h1>
          </div>
          <p className="text-muted-foreground ml-12">
            Gérez toutes vos notifications en un seul endroit
          </p>
        </div>

        {/* Actions Bar */}
        <Card className="p-4 mb-6 border-border">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <Filter className="w-5 h-5 text-muted-foreground" />
              <div className="flex gap-2">
                <Button
                  onClick={() => setFilter('all')}
                  variant={filter === 'all' ? 'default' : 'outline'}
                  size="sm"
                  className={filter === 'all' ? 'bg-green-600 hover:bg-green-700' : ''}
                >
                  Toutes ({notificationsWithoutMessages.length})
                </Button>
                <Button
                  onClick={() => setFilter('unread')}
                  variant={filter === 'unread' ? 'default' : 'outline'}
                  size="sm"
                  className={filter === 'unread' ? 'bg-green-600 hover:bg-green-700' : ''}
                >
                  Non lues ({notificationsWithoutMessages.filter(n => !n.read).length})
                </Button>
              </div>
            </div>

            {notificationsWithoutMessages.some(n => !n.read) && (
              <Button
                onClick={markAllAsRead}
                variant="outline"
                size="sm"
              >
                <Check className="w-4 h-4 mr-2" />
                Tout marquer comme lu
              </Button>
            )}
          </div>
        </Card>

        {/* Notifications List */}
        {filteredNotifications.length === 0 ? (
          <Card className="p-12 text-center border-border">
            <Bell className="w-16 h-16 mx-auto mb-4 text-muted-foreground opacity-50" />
            <h3 className="text-foreground mb-2">
              {filter === 'unread' ? 'Aucune notification non lue' : 'Aucune notification'}
            </h3>
            <p className="text-muted-foreground">
              {filter === 'unread' 
                ? 'Vous avez tout lu ! 🎉'
                : 'Vos notifications apparaîtront ici'
              }
            </p>
          </Card>
        ) : (
          <div className="space-y-3">
            {filteredNotifications.map((notification) => (
              <Card
                key={notification.id}
                className={`p-5 border-border hover:shadow-md transition-all cursor-pointer group ${
                  !notification.read 
                    ? 'bg-green-50 dark:bg-green-950/10 border-l-4 border-l-green-600' 
                    : ''
                }`}
                onClick={() => {
                  void markAsRead(notification.id);
                  if (notification.actionUrl) {
                    navigate(notification.actionUrl);
                  }
                }}
              >
                <div className="flex gap-4">
                  {/* Icon or Avatar */}
                  <div className={`w-12 h-12 rounded-full flex items-center justify-center flex-shrink-0 ${getIconBg(notification.type)}`}>
                    {notification.avatar ? (
                      <img
                        src={notification.avatar}
                        alt=""
                        className="w-12 h-12 rounded-full object-cover"
                      />
                    ) : (
                      getIcon(notification.type)
                    )}
                  </div>

                  {/* Content */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <h3 className={`font-medium ${
                        !notification.read ? 'text-foreground' : 'text-muted-foreground'
                      }`}>
                        {notification.title}
                      </h3>
                      {!notification.read && (
                        <div className="w-2.5 h-2.5 bg-green-600 rounded-full flex-shrink-0 mt-1.5"></div>
                      )}
                    </div>
                    <p className="text-sm text-muted-foreground mb-3">
                      {notification.message}
                    </p>
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-muted-foreground">
                        {notification.time}
                      </span>
                      <div className="flex items-center gap-2">
                        {getContactLabel(notification) && notification.actionUrl && (
                          <Button
                            onClick={(e) => {
                              e.stopPropagation();
                              void markAsRead(notification.id);
                              navigate(notification.actionUrl!);
                            }}
                            size="sm"
                            className="h-8 bg-green-600 px-3 text-xs text-white hover:bg-green-700"
                          >
                            {getContactLabel(notification)}
                          </Button>
                        )}
                        <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                          {!notification.read && (
                            <Button
                              onClick={(e) => {
                                e.stopPropagation();
                                markAsRead(notification.id);
                              }}
                              size="sm"
                              variant="ghost"
                              className="h-8 text-xs"
                            >
                              <Check className="w-3 h-3 mr-1" />
                              Marquer comme lu
                            </Button>
                          )}
                          <Button
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteNotification(notification.id);
                            }}
                            size="sm"
                            variant="ghost"
                            className="h-8 text-xs text-red-600 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/30"
                          >
                            <Trash2 className="w-3 h-3 mr-1" />
                            Supprimer
                          </Button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

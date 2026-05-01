import { useEffect, useMemo, useState } from 'react';
import { Bell, RefreshCw } from 'lucide-react';
import { AdminLayout } from './AdminLayout';
import { Card } from './ui/card';
import { Input } from './ui/input';
import { Button } from './ui/button';
import { adminApi, type AdminNotificationListItem } from '../lib/api/admin.api';
import { ApiError } from '../lib/api/client';

export default function AdminNotifications() {
  const [notifications, setNotifications] = useState<AdminNotificationListItem[]>([]);
  const [typeFilter, setTypeFilter] = useState('');
  const [userIdFilter, setUserIdFilter] = useState('');
  const [readFilter, setReadFilter] = useState<'all' | 'read' | 'unread'>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadNotifications = async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const data = await adminApi.listNotifications({
        type: typeFilter || undefined,
        userId: userIdFilter || undefined,
        read: readFilter === 'all' ? undefined : readFilter === 'read',
      });
      setNotifications(data);
    } catch (error) {
      setErrorMessage(
        error instanceof ApiError
          ? error.message
          : 'Impossible de charger les notifications admin.',
      );
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadNotifications();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stats = useMemo(() => {
    const read = notifications.filter((item) => item.read).length;
    const unread = notifications.length - read;
    return { read, unread };
  }, [notifications]);

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Notifications</h1>
          <p className="text-muted-foreground">Supervision des notifications persistees.</p>
        </div>

        <Card className="p-4 space-y-3">
          <div className="grid gap-3 md:grid-cols-3">
            <Input
              value={typeFilter}
              onChange={(event) => setTypeFilter(event.target.value)}
              placeholder="Filtre type (ex: message)"
            />
            <Input
              value={userIdFilter}
              onChange={(event) => setUserIdFilter(event.target.value)}
              placeholder="Filtre userId"
            />
            <select
              value={readFilter}
              onChange={(event) => setReadFilter(event.target.value as typeof readFilter)}
              className="rounded-md border bg-background px-3 py-2 text-sm"
            >
              <option value="all">Toutes</option>
              <option value="unread">Non lues</option>
              <option value="read">Lues</option>
            </select>
          </div>
          <Button variant="outline" size="sm" onClick={() => void loadNotifications()}>
            <RefreshCw className="mr-2 h-4 w-4" />
            Recharger
          </Button>
        </Card>

        <div className="grid gap-3 md:grid-cols-2">
          <Card className="p-4">
            <p className="text-sm text-muted-foreground">Total</p>
            <p className="mt-1 text-2xl font-semibold">{notifications.length}</p>
          </Card>
          <Card className="p-4">
            <p className="text-sm text-muted-foreground">Lues / Non lues</p>
            <p className="mt-1 text-2xl font-semibold">
              {stats.read} / {stats.unread}
            </p>
          </Card>
        </div>

        {isLoading && <Card className="p-4 text-muted-foreground">Chargement des notifications...</Card>}

        {!isLoading && errorMessage && <Card className="p-4 text-red-600">{errorMessage}</Card>}

        {!isLoading && !errorMessage && notifications.length === 0 && (
          <Card className="p-4 text-muted-foreground">Aucune notification trouvee.</Card>
        )}

        {!isLoading && !errorMessage && notifications.length > 0 && (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50">
                  <tr>
                    <th className="px-4 py-3 text-left">Notification</th>
                    <th className="px-4 py-3 text-left">Utilisateur</th>
                    <th className="px-4 py-3 text-left">Type</th>
                    <th className="px-4 py-3 text-left">Statut</th>
                    <th className="px-4 py-3 text-left">Date</th>
                  </tr>
                </thead>
                <tbody>
                  {notifications.map((item) => (
                    <tr key={item.id} className="border-t">
                      <td className="px-4 py-3">
                        <p className="inline-flex items-center gap-1 font-medium">
                          <Bell className="h-4 w-4 text-muted-foreground" />
                          {item.title}
                        </p>
                        <p className="text-xs text-muted-foreground">{item.message}</p>
                        {item.actionUrl ? (
                          <p className="text-xs text-muted-foreground">Action: {item.actionUrl}</p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3">{item.userId}</td>
                      <td className="px-4 py-3">{item.type}</td>
                      <td className="px-4 py-3">
                        <span className={item.read ? 'text-muted-foreground' : 'text-blue-700'}>
                          {item.read ? 'Lue' : 'Non lue'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {new Date(item.createdAt).toLocaleString('fr-CA')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </div>
    </AdminLayout>
  );
}

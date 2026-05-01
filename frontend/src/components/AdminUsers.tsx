import { useEffect, useMemo, useState } from 'react';
import { Search, ShieldAlert, UserCheck, UserX } from 'lucide-react';
import { toast } from 'sonner';
import { AdminLayout } from './AdminLayout';
import { Card } from './ui/card';
import { Input } from './ui/input';
import { Button } from './ui/button';
import { adminApi, type AdminUserListItem } from '../lib/api/admin.api';
import { ApiError } from '../lib/api/client';
import { type UserRole } from '../lib/api/types';
import { useAuth } from '../contexts/AuthContext';

function formatName(user: AdminUserListItem) {
  const fullName = [user.firstName, user.lastName].filter(Boolean).join(' ').trim();
  return fullName || user.email;
}

export default function AdminUsers() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<AdminUserListItem[]>([]);
  const [query, setQuery] = useState('');
  const [searchValue, setSearchValue] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pendingUserId, setPendingUserId] = useState<string | null>(null);

  const loadUsers = async (search?: string) => {
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const data = await adminApi.listUsers(search);
      setUsers(data);
    } catch (error) {
      const message =
        error instanceof ApiError ? error.message : 'Impossible de charger les utilisateurs.';
      setErrorMessage(message);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadUsers();
  }, []);

  const stats = useMemo(() => {
    const active = users.filter((user) => user.isActive).length;
    const inactive = users.length - active;
    const admins = users.filter((user) => user.role === 'ADMIN').length;
    return { active, inactive, admins };
  }, [users]);

  const handleSearch = async (event: React.FormEvent) => {
    event.preventDefault();
    setQuery(searchValue.trim());
    await loadUsers(searchValue);
  };

  const handleToggleStatus = async (user: AdminUserListItem) => {
    if (currentUser?.id === user.id) {
      toast.error('Action interdite sur votre propre compte.');
      return;
    }

    const actionLabel = user.isActive ? 'desactiver' : 'activer';
    if (!window.confirm(`Confirmer ${actionLabel} le compte ${user.email} ?`)) {
      return;
    }

    setPendingUserId(user.id);
    try {
      const updated = await adminApi.updateUserStatus(user.id, !user.isActive);
      setUsers((current) => current.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)));
      toast.success(updated.isActive ? 'Compte active.' : 'Compte desactive.');
    } catch (error) {
      const message =
        error instanceof ApiError ? error.message : 'Impossible de modifier le statut utilisateur.';
      toast.error(message);
    } finally {
      setPendingUserId(null);
    }
  };

  const handleRoleChange = async (user: AdminUserListItem, role: UserRole) => {
    if (user.role === role) return;
    if (currentUser?.id === user.id) {
      toast.error('Action interdite sur votre propre compte.');
      return;
    }

    if (!window.confirm(`Confirmer le changement de role vers ${role} pour ${user.email} ?`)) {
      return;
    }

    setPendingUserId(user.id);
    try {
      const updated = await adminApi.updateUserRole(user.id, role);
      setUsers((current) => current.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)));
      toast.success('Role mis a jour.');
    } catch (error) {
      const message =
        error instanceof ApiError ? error.message : 'Impossible de modifier le role utilisateur.';
      toast.error(message);
    } finally {
      setPendingUserId(null);
    }
  };

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Utilisateurs</h1>
          <p className="text-muted-foreground">Gestion des comptes et roles.</p>
        </div>

        <form onSubmit={handleSearch} className="flex gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              value={searchValue}
              onChange={(event) => setSearchValue(event.target.value)}
              placeholder="Rechercher par nom ou email"
              className="pl-9"
            />
          </div>
          <Button type="submit">Rechercher</Button>
        </form>

        <div className="grid gap-3 md:grid-cols-3">
          <Card className="p-4">
            <p className="text-sm text-muted-foreground">Actifs</p>
            <p className="mt-1 text-2xl font-semibold">{stats.active}</p>
          </Card>
          <Card className="p-4">
            <p className="text-sm text-muted-foreground">Desactives</p>
            <p className="mt-1 text-2xl font-semibold">{stats.inactive}</p>
          </Card>
          <Card className="p-4">
            <p className="text-sm text-muted-foreground">Admins</p>
            <p className="mt-1 text-2xl font-semibold">{stats.admins}</p>
          </Card>
        </div>

        {isLoading && <Card className="p-4 text-muted-foreground">Chargement des utilisateurs...</Card>}

        {!isLoading && errorMessage && (
          <Card className="p-4 text-red-600">{errorMessage}</Card>
        )}

        {!isLoading && !errorMessage && users.length === 0 && (
          <Card className="p-4 text-muted-foreground">
            Aucun utilisateur trouve{query ? ` pour "${query}"` : ''}.
          </Card>
        )}

        {!isLoading && !errorMessage && users.length > 0 && (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50">
                  <tr>
                    <th className="px-4 py-3 text-left">Utilisateur</th>
                    <th className="px-4 py-3 text-left">Role</th>
                    <th className="px-4 py-3 text-left">Statut</th>
                    <th className="px-4 py-3 text-left">Inscription</th>
                    <th className="px-4 py-3 text-left">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((user) => {
                    const isPending = pendingUserId === user.id;
                    const isSelf = currentUser?.id === user.id;
                    return (
                      <tr key={user.id} className="border-t">
                        <td className="px-4 py-3">
                          <p className="font-medium">{formatName(user)}</p>
                          <p className="text-xs text-muted-foreground">{user.email}</p>
                        </td>
                        <td className="px-4 py-3">
                          <select
                            className="rounded border bg-background px-2 py-1"
                            value={user.role}
                            onChange={(event) => void handleRoleChange(user, event.target.value as UserRole)}
                            disabled={isPending || isSelf}
                          >
                            <option value="PASSAGER">PASSAGER</option>
                            <option value="CONDUCTEUR">CONDUCTEUR</option>
                            <option value="ADMIN">ADMIN</option>
                          </select>
                        </td>
                        <td className="px-4 py-3">
                          <span className={user.isActive ? 'text-green-700' : 'text-red-600'}>
                            {user.isActive ? 'Actif' : 'Desactive'}
                          </span>
                        </td>
                        <td className="px-4 py-3">{new Date(user.createdAt).toLocaleString('fr-CA')}</td>
                        <td className="px-4 py-3">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isPending || isSelf}
                            onClick={() => void handleToggleStatus(user)}
                          >
                            {user.isActive ? <UserX className="mr-1 h-4 w-4" /> : <UserCheck className="mr-1 h-4 w-4" />}
                            {user.isActive ? 'Desactiver' : 'Activer'}
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        )}

        <p className="text-xs text-muted-foreground flex items-center gap-1">
          <ShieldAlert className="h-3.5 w-3.5" />
          Actions admin executees via API backend protegee.
        </p>
      </div>
    </AdminLayout>
  );
}

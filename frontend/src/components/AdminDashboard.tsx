import { useEffect, useState } from 'react';
import { Users, Car, CalendarCheck2, CreditCard, Loader2, RefreshCw } from 'lucide-react';
import { AdminLayout } from './AdminLayout';
import { Card } from './ui/card';
import { Button } from './ui/button';
import { adminApi, type AdminDashboardStats } from '../lib/api/admin.api';
import { ApiError } from '../lib/api/client';

const metricCards = [
  {
    key: 'totalUsers',
    label: 'Utilisateurs',
    icon: Users,
    accent: 'text-blue-600',
  },
  {
    key: 'totalTrips',
    label: 'Trajets',
    icon: Car,
    accent: 'text-green-600',
  },
  {
    key: 'totalReservations',
    label: 'Reservations',
    icon: CalendarCheck2,
    accent: 'text-orange-600',
  },
  {
    key: 'totalPayments',
    label: 'Paiements',
    icon: CreditCard,
    accent: 'text-purple-600',
  },
] as const;

/**
 * AdminDashboard
 *
 * Rôle :
 *   Page d'accueil admin : KPIs (utilisateurs, trajets, paiements) +
 *   raccourcis vers les sections de modération. Réservé aux comptes
 *   ADMIN actifs (vérifié par AdminRoleGuard côté backend ET par
 *   le router côté frontend qui redirige sinon).
 */
export default function AdminDashboard() {
  const [stats, setStats] = useState<AdminDashboardStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadDashboard = async () => {
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const data = await adminApi.getDashboard();
      setStats(data);
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message || 'Impossible de charger le tableau de bord admin.');
      } else {
        setErrorMessage('Impossible de charger le tableau de bord admin.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadDashboard();
  }, []);

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Tableau de bord admin</h1>
          <p className="text-muted-foreground">Vue globale de la plateforme.</p>
        </div>

        {isLoading && (
          <Card className="p-6 flex items-center gap-3 text-muted-foreground">
            <Loader2 className="w-5 h-5 animate-spin" />
            Chargement des donnees admin...
          </Card>
        )}

        {!isLoading && errorMessage && (
          <Card className="p-6 space-y-3">
            <p className="text-sm text-red-600">{errorMessage}</p>
            <Button type="button" variant="outline" onClick={() => void loadDashboard()}>
              <RefreshCw className="w-4 h-4 mr-2" />
              Reessayer
            </Button>
          </Card>
        )}

        {!isLoading && !errorMessage && stats && (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              {metricCards.map((card) => {
                const Icon = card.icon;
                const value = stats[card.key];

                return (
                  <Card key={card.key} className="p-5">
                    <div className="flex items-center justify-between">
                      <p className="text-sm text-muted-foreground">{card.label}</p>
                      <Icon className={`w-5 h-5 ${card.accent}`} />
                    </div>
                    <p className="mt-2 text-2xl font-semibold text-foreground">{value}</p>
                  </Card>
                );
              })}
            </div>

            <Card className="p-5">
              <h2 className="text-lg font-semibold text-foreground mb-3">Indicateurs rapides</h2>
              <div className="grid gap-2 text-sm text-muted-foreground sm:grid-cols-3">
                <p>Trajets actifs: <span className="font-medium text-foreground">{stats.activeTrips}</span></p>
                <p>Reservations en attente: <span className="font-medium text-foreground">{stats.pendingReservations}</span></p>
                <p>Paiements reussis: <span className="font-medium text-foreground">{stats.succeededPayments}</span></p>
              </div>
            </Card>
          </>
        )}
      </div>
    </AdminLayout>
  );
}

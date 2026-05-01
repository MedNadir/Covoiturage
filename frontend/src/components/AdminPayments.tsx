import { useEffect, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { AdminLayout } from './AdminLayout';
import { Card } from './ui/card';
import { Button } from './ui/button';
import { adminApi, type AdminPaymentListItem } from '../lib/api/admin.api';
import { ApiError } from '../lib/api/client';

function payerName(payment: AdminPaymentListItem) {
  return [payment.payer.firstName, payment.payer.lastName].filter(Boolean).join(' ').trim() || payment.payer.email;
}

function formatMoney(amountCents: number, currency: string) {
  return `${(amountCents / 100).toFixed(2)} ${currency.toUpperCase()}`;
}

export default function AdminPayments() {
  const [payments, setPayments] = useState<AdminPaymentListItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pendingPaymentId, setPendingPaymentId] = useState<string | null>(null);

  const loadPayments = async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const data = await adminApi.listPayments();
      setPayments(data);
    } catch (error) {
      setErrorMessage(error instanceof ApiError ? error.message : 'Impossible de charger les paiements admin.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadPayments();
  }, []);

  const stats = useMemo(() => {
    const total = payments.reduce((sum, payment) => sum + payment.amount, 0);
    const succeeded = payments.filter((payment) => payment.status === 'succeeded').length;
    const failed = payments.filter((payment) => payment.status === 'failed').length;
    return { total, succeeded, failed };
  }, [payments]);

  const handleReconcile = async (paymentId: string) => {
    setPendingPaymentId(paymentId);
    try {
      const response = await adminApi.reconcilePayment(paymentId);
      setPayments((current) =>
        current.map((item) => (item.id === response.payment.id ? { ...item, ...response.payment } : item)),
      );
      toast.success(`Reconcile: ${response.result.outcome}`);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : 'Echec de reconcile.');
    } finally {
      setPendingPaymentId(null);
    }
  };

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Paiements</h1>
          <p className="text-muted-foreground">Supervision et reconcile des paiements.</p>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          <Card className="p-4">
            <p className="text-sm text-muted-foreground">Montant cumule</p>
            <p className="mt-1 text-2xl font-semibold">{formatMoney(stats.total, 'cad')}</p>
          </Card>
          <Card className="p-4">
            <p className="text-sm text-muted-foreground">Paiements succeeded</p>
            <p className="mt-1 text-2xl font-semibold">{stats.succeeded}</p>
          </Card>
          <Card className="p-4">
            <p className="text-sm text-muted-foreground">Paiements failed</p>
            <p className="mt-1 text-2xl font-semibold">{stats.failed}</p>
          </Card>
        </div>

        {isLoading && <Card className="p-4 text-muted-foreground">Chargement des paiements...</Card>}

        {!isLoading && errorMessage && (
          <Card className="p-4 text-red-600">
            <p>{errorMessage}</p>
            <Button variant="outline" size="sm" onClick={() => void loadPayments()} className="mt-3">
              <RefreshCw className="h-4 w-4 mr-1" /> Recharger
            </Button>
          </Card>
        )}

        {!isLoading && !errorMessage && payments.length === 0 && (
          <Card className="p-4 text-muted-foreground">Aucun paiement disponible.</Card>
        )}

        {!isLoading && !errorMessage && payments.length > 0 && (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50">
                  <tr>
                    <th className="px-4 py-3 text-left">Paiement</th>
                    <th className="px-4 py-3 text-left">Payeur</th>
                    <th className="px-4 py-3 text-left">Montant</th>
                    <th className="px-4 py-3 text-left">Reservation</th>
                    <th className="px-4 py-3 text-left">Statut</th>
                    <th className="px-4 py-3 text-left">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((payment) => (
                    <tr key={payment.id} className="border-t">
                      <td className="px-4 py-3">
                        <p className="font-medium">{payment.id}</p>
                        <p className="text-xs text-muted-foreground">{payment.paymentIntentId}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium">{payerName(payment)}</p>
                        <p className="text-xs text-muted-foreground">{payment.payer.email}</p>
                      </td>
                      <td className="px-4 py-3">{formatMoney(payment.amount, payment.currency)}</td>
                      <td className="px-4 py-3">{payment.reservationId ?? 'Aucune'}</td>
                      <td className="px-4 py-3">{payment.status}</td>
                      <td className="px-4 py-3">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={pendingPaymentId === payment.id}
                          onClick={() => void handleReconcile(payment.id)}
                        >
                          {pendingPaymentId === payment.id ? 'Reconcile...' : 'Reconcile'}
                        </Button>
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

import { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { AdminLayout } from './AdminLayout';
import { Card } from './ui/card';
import { adminApi, type AdminDiagnosticsResponse } from '../lib/api/admin.api';
import { ApiError } from '../lib/api/client';

type SectionKey = keyof AdminDiagnosticsResponse['sections'];

const labels: Record<SectionKey, string> = {
  paymentsSucceededReservationNotConfirmed: 'Payments succeeded avec reservation non confirmee',
  cancelledReservationWithInFlightPayment: 'Reservation cancellee avec paiement in-flight',
  expiredSeatHoldsStillActive: 'Seat holds expires encore actifs',
  tripInventoryInconsistencies: 'Incoherences inventaire trajet',
  conversationStatusMismatches: 'Conversations non autorisees par statut reservation',
};

export default function AdminDiagnostics() {
  const [diagnostics, setDiagnostics] = useState<AdminDiagnosticsResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const loadDiagnostics = async () => {
      setIsLoading(true);
      setErrorMessage(null);
      try {
        const data = await adminApi.getDiagnostics();
        setDiagnostics(data);
      } catch (error) {
        setErrorMessage(error instanceof ApiError ? error.message : 'Impossible de charger les diagnostics.');
      } finally {
        setIsLoading(false);
      }
    };

    void loadDiagnostics();
  }, []);

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Diagnostics</h1>
          <p className="text-muted-foreground">Anomalies metier detectees cote backend.</p>
        </div>

        {isLoading && <Card className="p-4 text-muted-foreground">Chargement des diagnostics...</Card>}

        {!isLoading && errorMessage && <Card className="p-4 text-red-600">{errorMessage}</Card>}

        {!isLoading && !errorMessage && diagnostics && (
          <>
            <Card className="p-4 text-sm text-muted-foreground">
              Derniere generation: {new Date(diagnostics.generatedAt).toLocaleString('fr-CA')}
            </Card>

            {(Object.keys(diagnostics.sections) as SectionKey[]).map((sectionKey) => {
              const section = diagnostics.sections[sectionKey];
              return (
                <Card key={sectionKey} className="p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="font-semibold text-foreground inline-flex items-center gap-2">
                      <AlertTriangle className="h-4 w-4 text-orange-500" />
                      {labels[sectionKey]}
                    </p>
                    <span className="text-sm text-muted-foreground">{section.count}</span>
                  </div>

                  {section.items.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Aucune anomalie detectee.</p>
                  ) : (
                    <div className="space-y-2">
                      {section.items.map((item, index) => (
                        <pre
                          key={`${sectionKey}-${index}`}
                          className="rounded bg-muted p-3 text-xs overflow-x-auto"
                        >
                          {JSON.stringify(item, null, 2)}
                        </pre>
                      ))}
                    </div>
                  )}
                </Card>
              );
            })}
          </>
        )}
      </div>
    </AdminLayout>
  );
}

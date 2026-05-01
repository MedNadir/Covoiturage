import { Clock, Leaf, TrendingUp } from 'lucide-react';
import { Card } from '../ui/card';
import type { UserStatsDto } from '../../lib/api/users.api';

interface DashboardStatsCardsProps {
  isDriverMode: boolean;
  stats: UserStatsDto;
}

export function DashboardStatsCards({ isDriverMode, stats }: DashboardStatsCardsProps) {
  const monthlyAmount = isDriverMode ? stats.monthlyEarnings : stats.monthlySaved;

  const monthlyAmountDisplay = new Intl.NumberFormat('fr-CA', {
    style: 'currency',
    currency: 'CAD',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(monthlyAmount);

  const co2AvoidedDisplay = `${new Intl.NumberFormat('fr-CA', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(stats.co2Avoided)} kg`;

  const completedTripsDisplay = new Intl.NumberFormat('fr-CA').format(
    stats.completedTripsCount,
  );

  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
      <Card className="p-4">
        <div className="flex items-center gap-3">
          <TrendingUp className="w-5 h-5 text-green-600" />
          <div>
            <p className="text-2xl text-green-600">{monthlyAmountDisplay}</p>
            <p className="text-xs text-muted-foreground">
              {isDriverMode ? 'Revenus (ce mois)' : 'Économies estimées (ce mois)'}
            </p>
          </div>
        </div>
      </Card>
      <Card className="p-4">
        <div className="flex items-center gap-3">
          <Leaf className="w-5 h-5 text-emerald-600" />
          <div>
            <p className="text-2xl text-emerald-600">{co2AvoidedDisplay}</p>
            <p className="text-xs text-muted-foreground">CO₂ évité estimé</p>
          </div>
        </div>
      </Card>
      <Card className="p-4">
        <div className="flex items-center gap-3">
          <Clock className="w-5 h-5 text-blue-600" />
          <div>
            <p className="text-2xl text-blue-600">{completedTripsDisplay}</p>
            <p className="text-xs text-muted-foreground">Trajets conduits (terminés)</p>
          </div>
        </div>
      </Card>
    </div>
  );
}

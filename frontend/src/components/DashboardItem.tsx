import { Calendar, Clock, Edit, MapPin, Trash2 } from 'lucide-react';
import { Button } from './ui/button';
import { Card } from './ui/card';
import type { TripDashboardViewDto } from '../lib/api/trips.api';

type DashboardItemProps = {
  ride: TripDashboardViewDto;
  variant?: 'active' | 'history';
  onEdit?: (ride: TripDashboardViewDto) => void;
  onDelete?: (rideId: string) => void;
};

export function DashboardItem({
  ride,
  variant = 'active',
  onEdit,
  onDelete,
}: DashboardItemProps) {
  const isHistory = variant === 'history';
  const mapPinTone = isHistory ? 'text-blue-500' : 'text-green-500';

  return (
    <Card className="p-5">
      <div className="mb-2 flex items-center gap-2">
        <MapPin className={`h-4 w-4 ${mapPinTone}`} />
        <span>{ride.from}</span>
        <span>{isHistory ? '->' : '→'}</span>
        <span>{ride.to}</span>
      </div>
      <div className="mb-3 flex items-center gap-4 text-sm text-muted-foreground">
        <div className="flex items-center gap-1">
          <Calendar className="h-4 w-4" />
          {ride.date}
        </div>
        <div className="flex items-center gap-1">
          <Clock className="h-4 w-4" />
          {ride.time}
        </div>
      </div>

      {isHistory ? (
        <span className="text-sm">
          {ride.availableSeats} places • {ride.price}$ /place
        </span>
      ) : (
        <div className="flex items-center justify-between">
          <span className="text-sm">
            {ride.availableSeats} places • {ride.price}$ /place
          </span>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => onEdit?.(ride)}
              disabled={!onEdit}
            >
              <Edit className="mr-1 h-4 w-4" />
              Modifier
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => onDelete?.(ride.id)}
              disabled={!onDelete}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}

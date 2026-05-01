import { CheckCircle, MapPin, Star } from 'lucide-react';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import type { BookingRide } from './booking.types';

type BookingStepConfirmationProps = {
  ride: BookingRide;
  seats: number;
  totalPrice: number;
  onCloseFlow: () => void;
};

export function BookingStepConfirmation({
  ride,
  seats,
  totalPrice,
  onCloseFlow,
}: BookingStepConfirmationProps) {
  return (
    <div className="space-y-6 text-center">
      <div className="flex justify-center">
        <div className="animate-in zoom-in flex h-20 w-20 items-center justify-center rounded-full bg-green-100 duration-500 dark:bg-green-950/30">
          <CheckCircle className="h-12 w-12 text-green-600" />
        </div>
      </div>

      <div>
        <h3 className="mb-2 text-2xl font-medium text-foreground">
          Paiement confirmé !
        </h3>
        <p className="text-muted-foreground">
          Votre réservation et votre paiement ont été confirmés avec succès.
        </p>
      </div>

      <Card className="space-y-4 border-border p-6 text-left">
        <div className="flex items-center gap-4 border-b border-border pb-4">
          <img
            src={ride.driverImage}
            alt={ride.driverName}
            className="h-12 w-12 rounded-full object-cover"
          />
          <div>
            <p className="font-medium text-foreground">{ride.driverName}</p>
            <div className="flex items-center gap-1 text-sm text-muted-foreground">
              <Star className="h-3 w-3 fill-yellow-400 text-yellow-400" />
              <span>{ride.driverRating}</span>
            </div>
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex items-start gap-3">
            <MapPin className="mt-0.5 h-5 w-5 text-green-600" />
            <div className="flex-1">
              <p className="text-xs text-muted-foreground">Départ</p>
              <p className="text-foreground">{ride.from}</p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <MapPin className="mt-0.5 h-5 w-5 text-red-600" />
            <div className="flex-1">
              <p className="text-xs text-muted-foreground">Arrivée</p>
              <p className="text-foreground">{ride.to}</p>
            </div>
          </div>
        </div>

        <div className="border-t border-border pt-4">
          <div className="mb-4 grid grid-cols-2 gap-4">
            <div>
              <p className="text-xs text-muted-foreground">Date</p>
              <p className="text-foreground">{ride.date}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Heure</p>
              <p className="text-foreground">{ride.time}</p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <p className="text-xs text-muted-foreground">Places réservées</p>
              <p className="text-foreground">{seats}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Montant payé</p>
              <p className="font-bold text-green-600">{totalPrice}$</p>
            </div>
          </div>
        </div>
      </Card>

      <div className="space-y-3">
        <Button
          onClick={onCloseFlow}
          className="h-12 w-full bg-green-600 text-white hover:bg-green-700"
        >
          Voir mes trajets
        </Button>
        <Button onClick={onCloseFlow} variant="outline" className="w-full">
          Retour au tableau de bord
        </Button>
      </div>
    </div>
  );
}

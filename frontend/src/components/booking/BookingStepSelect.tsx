import {
  Calendar,
  Clock,
  CreditCard,
  MapPin,
  Smartphone,
  Star,
  User,
  Wallet,
} from 'lucide-react';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import type { BookingRide, BookingStep } from './booking.types';

type BookingStepSelectProps = {
  step: Extract<BookingStep, 'summary' | 'payment-method'>;
  ride: BookingRide;
  seats: number;
  onSeatsChange: (next: number) => void;
  totalPrice: number;
  primaryActionLabel: string;
  isLocked: boolean;
  onContinueToPayment: () => void;
  onSelectCardPayment: () => void;
  onQuickPayment: (method: 'apple-pay' | 'google-pay' | 'wallet') => void;
};

export function BookingStepSelect({
  step,
  ride,
  seats,
  onSeatsChange,
  totalPrice,
  primaryActionLabel,
  isLocked,
  onContinueToPayment,
  onSelectCardPayment,
  onQuickPayment,
}: BookingStepSelectProps) {
  if (step === 'summary') {
    return (
      <div className="space-y-6">
        <Card className="border-border bg-muted/50 p-6">
          <div className="mb-4 flex items-center gap-4">
            <img
              src={ride.driverImage}
              alt={ride.driverName}
              className="h-16 w-16 rounded-full border-2 border-green-500 object-cover"
            />
            <div className="flex-1">
              <h3 className="font-medium text-foreground">{ride.driverName}</h3>
              <div className="flex items-center gap-1 text-sm text-muted-foreground">
                <Star className="h-4 w-4 fill-yellow-400 text-yellow-400" />
                <span>{ride.driverRating}</span>
              </div>
            </div>
          </div>
        </Card>

        <Card className="space-y-4 border-border p-6">
          <div>
            <p className="mb-2 text-xs text-muted-foreground">Itinéraire</p>
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-green-100 dark:bg-green-950/30">
                  <MapPin className="h-4 w-4 text-green-600" />
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Départ</p>
                  <p className="font-medium text-foreground">{ride.from}</p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-red-100 dark:bg-red-950/30">
                  <MapPin className="h-4 w-4 text-red-600" />
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Arrivée</p>
                  <p className="font-medium text-foreground">{ride.to}</p>
                </div>
              </div>
            </div>
          </div>

          <div className="border-t border-border pt-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-muted-foreground" />
                <div>
                  <p className="text-xs text-muted-foreground">Date</p>
                  <p className="text-sm font-medium text-foreground">{ride.date}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-muted-foreground" />
                <div>
                  <p className="text-xs text-muted-foreground">Heure</p>
                  <p className="text-sm font-medium text-foreground">{ride.time}</p>
                </div>
              </div>
            </div>
          </div>
        </Card>

        <div>
          <Label htmlFor="seats" className="mb-2 block text-foreground">
            Nombre de places
          </Label>
          <Input
            id="seats"
            type="number"
            min="1"
            max={ride.availableSeats}
            value={seats}
            onChange={(e) => {
              const nextValue = Number.parseInt(e.target.value, 10) || 1;
              onSeatsChange(Math.max(1, Math.min(ride.availableSeats, nextValue)));
            }}
            className="w-full"
          />
          <p className="mt-1 text-xs text-muted-foreground">
            {ride.availableSeats} place(s) disponible(s)
          </p>
        </div>

        <Card className="border-green-200 bg-green-50 p-6 dark:border-green-800 dark:bg-green-950/20">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-foreground">Prix par place</span>
            <span className="text-foreground">{ride.price}$</span>
          </div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-foreground">Nombre de places</span>
            <span className="text-foreground">× {seats}</span>
          </div>
          <div className="mt-3 border-t border-green-300 pt-3 dark:border-green-700">
            <div className="flex items-center justify-between">
              <span className="text-lg font-medium text-foreground">Total</span>
              <span className="text-2xl font-bold text-green-600">{totalPrice}$</span>
            </div>
          </div>
        </Card>

        <Button
          onClick={onContinueToPayment}
          disabled={isLocked}
          className="h-12 w-full bg-green-600 text-white hover:bg-green-700"
        >
          {primaryActionLabel}
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="mb-4 text-muted-foreground">
        Choisissez votre mode de paiement préféré
      </p>

      <button
        onClick={onSelectCardPayment}
        className="group w-full rounded-xl border-2 border-border bg-card p-5 text-left transition-all hover:border-green-500"
      >
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-blue-100 transition-colors group-hover:bg-blue-200 dark:bg-blue-950/30 dark:group-hover:bg-blue-950/50">
            <CreditCard className="h-6 w-6 text-blue-600" />
          </div>
          <div className="flex-1">
            <p className="font-medium text-foreground">Carte bancaire</p>
            <p className="text-sm text-muted-foreground">Visa, Mastercard, Amex</p>
          </div>
        </div>
      </button>

      <button
        onClick={() => onQuickPayment('apple-pay')}
        disabled
        className="group w-full rounded-xl border-2 border-border bg-card p-5 text-left opacity-50 transition-all hover:border-green-500"
      >
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-gray-100 transition-colors group-hover:bg-gray-200 dark:bg-gray-800 dark:group-hover:bg-gray-700">
            <Smartphone className="h-6 w-6 text-gray-700 dark:text-gray-300" />
          </div>
          <div className="flex-1">
            <p className="font-medium text-foreground">Apple Pay</p>
            <p className="text-sm text-muted-foreground">Bientôt disponible</p>
          </div>
        </div>
      </button>

      <button
        onClick={() => onQuickPayment('google-pay')}
        disabled
        className="group w-full rounded-xl border-2 border-border bg-card p-5 text-left opacity-50 transition-all hover:border-green-500"
      >
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-green-100 transition-colors group-hover:bg-green-200 dark:bg-green-950/30 dark:group-hover:bg-green-950/50">
            <Smartphone className="h-6 w-6 text-green-600" />
          </div>
          <div className="flex-1">
            <p className="font-medium text-foreground">Google Pay</p>
            <p className="text-sm text-muted-foreground">Bientôt disponible</p>
          </div>
        </div>
      </button>

      <button
        onClick={() => onQuickPayment('wallet')}
        disabled
        className="group w-full rounded-xl border-2 border-border bg-card p-5 text-left opacity-50 transition-all hover:border-green-500"
      >
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-purple-100 transition-colors group-hover:bg-purple-200 dark:bg-purple-950/30 dark:group-hover:bg-purple-950/50">
            <Wallet className="h-6 w-6 text-purple-600" />
          </div>
          <div className="flex-1">
            <p className="font-medium text-foreground">Wallet La Cité</p>
            <p className="text-sm text-muted-foreground">Bientôt disponible</p>
          </div>
        </div>
      </button>

      <Card className="mt-6 border-border bg-muted/50 p-4">
        <div className="flex items-center justify-between">
          <span className="text-foreground">Montant à payer</span>
          <span className="text-xl font-bold text-green-600">{totalPrice}$</span>
        </div>
      </Card>
    </div>
  );
}

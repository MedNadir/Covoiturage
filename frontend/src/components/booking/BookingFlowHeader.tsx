import { ArrowLeft, X } from 'lucide-react';
import { Button } from '../ui/button';
import type { BookingStep } from './booking.types';

interface BookingFlowHeaderProps {
  step: BookingStep;
  onBack: () => void;
  onClose: () => void;
}

function stepTitle(step: BookingStep): string {
  switch (step) {
    case 'summary':
      return 'Récapitulatif du trajet';
    case 'payment-method':
      return 'Mode de paiement';
    case 'payment-form':
      return 'Informations de paiement';
    case 'confirmation':
      return 'Confirmation';
  }
}

function stepIndex(step: BookingStep): number {
  if (step === 'summary') return 1;
  if (step === 'payment-method') return 2;
  return 3;
}

export function BookingFlowHeader({ step, onBack, onClose }: BookingFlowHeaderProps) {
  const showProgress = step !== 'confirmation';
  const showBackButton = step !== 'summary' && step !== 'confirmation';
  const showCloseButton = step !== 'confirmation';

  return (
    <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-card p-4 sm:p-6">
      <div className="flex items-center gap-3">
        {showBackButton && (
          <Button onClick={onBack} variant="ghost" size="icon" className="mr-1">
            <ArrowLeft className="h-5 w-5" />
          </Button>
        )}
        <div>
          <h2 className="text-foreground">{stepTitle(step)}</h2>
          {showProgress && (
            <p className="mt-1 text-sm text-muted-foreground">
              Étape {stepIndex(step)} sur 3
            </p>
          )}
        </div>
      </div>

      {showCloseButton && (
        <Button onClick={onClose} variant="ghost" size="icon">
          <X className="h-5 w-5" />
        </Button>
      )}
    </div>
  );
}

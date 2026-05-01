import { DollarSign, Trash2, Users } from 'lucide-react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';

interface SeatsAndPriceSectionProps {
  availableSeats: number;
  price: number;
  isSubmitting: boolean;
  editMode: boolean;
  onAvailableSeatsChange: (value: number) => void;
  onPriceChange: (value: number) => void;
  onCancel: () => void;
  onNext: () => void;
  canProceedToItinerary: boolean;
  onDelete?: () => void;
}

const MAX_AVAILABLE_SEATS = 15;

export function SeatsAndPriceSection({
  availableSeats,
  price,
  isSubmitting,
  editMode,
  onAvailableSeatsChange,
  onPriceChange,
  onCancel,
  onNext,
  canProceedToItinerary,
  onDelete,
}: SeatsAndPriceSectionProps) {
  return (
    <>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <Label htmlFor="availableSeats">Places disponibles</Label>
          <div className="relative mt-2">
            <Users className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="availableSeats"
              type="number"
              min={1}
              max={MAX_AVAILABLE_SEATS}
              value={availableSeats}
              onChange={(e) =>
                onAvailableSeatsChange(
                  Math.min(
                    MAX_AVAILABLE_SEATS,
                    Math.max(1, Number(e.target.value) || 1),
                  ),
                )
              }
              className="mt-2 pl-9"
            />
          </div>
        </div>
        <div>
          <Label htmlFor="price">Prix par personne ($)</Label>
          <div className="relative mt-2">
            <DollarSign className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="price"
              type="number"
              min={0}
              step="0.5"
              value={price}
              onChange={(e) =>
                onPriceChange(Math.max(0, Number(e.target.value) || 0))
              }
              className="mt-2 pl-9"
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 pt-4 md:grid-cols-2">
        <Button type="button" variant="outline" onClick={onCancel} disabled={isSubmitting}>
          Annuler
        </Button>
        <Button
          type="button"
          onClick={onNext}
          disabled={!canProceedToItinerary || isSubmitting}
          className="bg-green-600 hover:bg-green-700"
        >
          {isSubmitting ? 'Enregistrement...' : editMode ? 'Mettre a jour' : 'Suivant : Itineraire'}
        </Button>
      </div>

      {editMode && onDelete && (
        <div className="pt-1">
          <Button
            type="button"
            variant="outline"
            className="text-red-600 border-red-300 hover:bg-red-50"
            onClick={onDelete}
            disabled={isSubmitting}
          >
            <Trash2 className="w-4 h-4 mr-2" />
            Supprimer
          </Button>
        </div>
      )}
    </>
  );
}

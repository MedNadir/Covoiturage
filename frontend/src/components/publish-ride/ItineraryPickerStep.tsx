import { MapPin, Trash2 } from 'lucide-react';
import { Button } from '../ui/button';
import { MapboxPointPicker } from '../MapboxPointPicker';
import type { AddressPoint, AddressState, AddressTarget } from './address.model';

interface ItineraryPickerStepProps {
  mapPickTarget: AddressTarget;
  setMapPickTarget: (target: AddressTarget) => void;
  activePoint: AddressPoint | null;
  onActivePointChange: (point: AddressPoint | null) => void;
  onResetActivePoint: () => void;
  onConfirmActivePoint: (point: AddressPoint | null) => void;
  addresses: AddressState;
  popularPlaces: AddressPoint[];
  onPopularPlacePick: (place: AddressPoint) => void;
  mapboxToken: string;
  resolveLabel: (latitude: number, longitude: number) => Promise<string>;
  isSubmitting: boolean;
  canPublish: boolean;
  editMode: boolean;
  onBack: () => void;
  onSubmit: () => void;
  onDelete?: () => void;
}

export function ItineraryPickerStep({
  mapPickTarget,
  setMapPickTarget,
  activePoint,
  onActivePointChange,
  onResetActivePoint,
  onConfirmActivePoint,
  addresses,
  popularPlaces,
  onPopularPlacePick,
  mapboxToken,
  resolveLabel,
  isSubmitting,
  canPublish,
  editMode,
  onBack,
  onSubmit,
  onDelete,
}: ItineraryPickerStepProps) {
  return (
    <>
      <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
        <span className="font-semibold">Selectionnez vos points :</span>{' '}
        Cliquez sur les boutons ci-dessous puis choisissez un lieu sur la carte.
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Button
          type="button"
          variant="outline"
          onClick={() => setMapPickTarget('departure')}
          className={
            mapPickTarget === 'departure'
              ? 'border-green-600 bg-green-600 text-white hover:bg-green-700'
              : ''
          }
        >
          <MapPin className="mr-2 h-4 w-4" /> Point de depart
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => setMapPickTarget('destination')}
          className={
            mapPickTarget === 'destination'
              ? 'border-red-600 bg-red-600 text-white hover:bg-red-700'
              : ''
          }
        >
          <MapPin className="mr-2 h-4 w-4" /> Point d'arrivee
        </Button>
      </div>

      <div className="rounded-xl border border-border bg-muted/20 p-3">
        <p className="mb-2 text-sm font-medium text-foreground">Lieux populaires a Ottawa :</p>
        <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
          {popularPlaces.map((place) => (
            <button
              key={place.label}
              type="button"
              className="rounded-md border border-border bg-background px-3 py-2 text-left text-sm hover:bg-muted"
              onClick={() => onPopularPlacePick(place)}
            >
              <MapPin className="mr-1 inline h-3 w-3 text-muted-foreground" />
              {place.label}
            </button>
          ))}
        </div>
      </div>

      <MapboxPointPicker
        token={mapboxToken}
        activeTarget={mapPickTarget}
        value={activePoint}
        onChange={onActivePointChange}
        onReset={onResetActivePoint}
        onConfirm={onConfirmActivePoint}
        resolveLabel={resolveLabel}
      />

      <div className="rounded-xl border border-border bg-muted/20 p-4">
        <div className="flex items-start gap-3">
          <MapPin className="mt-1 h-4 w-4 text-green-600" />
          <div>
            <p className="text-xs text-muted-foreground">Depart</p>
            <p className="font-medium text-foreground">
              {addresses.departure.location?.label || 'Non defini'}
            </p>
          </div>
        </div>
        <div className="mt-3 flex items-start gap-3">
          <MapPin className="mt-1 h-4 w-4 text-red-600" />
          <div>
            <p className="text-xs text-muted-foreground">Arrivee</p>
            <p className="font-medium text-foreground">
              {addresses.destination.location?.label || 'Non defini'}
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 pt-2 md:grid-cols-2">
        <Button type="button" variant="outline" onClick={onBack} disabled={isSubmitting}>
          Retour
        </Button>
        <Button
          type="button"
          onClick={onSubmit}
          disabled={!canPublish || isSubmitting}
          className="bg-green-600 hover:bg-green-700"
        >
          {isSubmitting
            ? 'Enregistrement...'
            : editMode
              ? 'Mettre a jour le trajet'
              : 'Publier le trajet'}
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


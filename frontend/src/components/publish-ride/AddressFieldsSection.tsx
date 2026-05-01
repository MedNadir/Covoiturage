import { MapboxAddressAutocomplete } from '../MapboxAddressAutocomplete';
import type { AddressPoint, AddressState, AddressTarget } from './address.model';

interface AddressFieldsSectionProps {
  addresses: AddressState;
  addressFieldErrors: {
    departure?: string;
    destination?: string;
  };
  onAddressLabelChange: (target: AddressTarget, value: string) => void;
  onAddressLocationSelect: (target: AddressTarget, location: AddressPoint | null) => void;
}

export function AddressFieldsSection({
  addresses,
  addressFieldErrors,
  onAddressLabelChange,
  onAddressLocationSelect,
}: AddressFieldsSectionProps) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div>
        <MapboxAddressAutocomplete
          id="departure"
          label="Depart"
          placeholder="Ex: Orleans, Gatineau..."
          value={addresses.departure.label}
          iconColorClassName="text-green-600"
          allowCurrentLocation
          externalError={addressFieldErrors.departure}
          isValidated={!!addresses.departure.location}
          onLabelChange={(value) => onAddressLabelChange('departure', value)}
          onLocationSelect={(location) =>
            onAddressLocationSelect('departure', location)
          }
        />
      </div>
      <div>
        <MapboxAddressAutocomplete
          id="destination"
          label="Arrivee"
          placeholder="College La Cite"
          value={addresses.destination.label}
          iconColorClassName="text-red-600"
          externalError={addressFieldErrors.destination}
          isValidated={!!addresses.destination.location}
          onLabelChange={(value) => onAddressLabelChange('destination', value)}
          onLocationSelect={(location) =>
            onAddressLocationSelect('destination', location)
          }
        />
      </div>
    </div>
  );
}

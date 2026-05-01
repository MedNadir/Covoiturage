import { useMemo, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { Label } from './ui/label';
import { geocodingApi, type GeocodingSuggestion } from '../lib/api/geocoding.api';
import { useMapboxAutocomplete } from '../hooks/useMapboxAutocomplete';
import { useAddressInput } from './address-input/useAddressInput';
import { AddressInput } from './address-input/AddressInput';
import { SuggestionsDropdown } from './address-input/SuggestionsDropdown';
import { AddressGeolocationButton } from './address-input/AddressGeolocationButton';
import type { AddressPoint } from './publish-ride/address.model';

interface MapboxAddressAutocompleteProps {
  id: string;
  label: string;
  placeholder: string;
  value: string;
  iconColorClassName?: string;
  allowCurrentLocation?: boolean;
  externalError?: string;
  isValidated?: boolean;
  onLabelChange: (value: string) => void;
  onLocationSelect: (location: AddressPoint | null) => void;
}

interface AddressValidatedBadgeProps {
  isValidated: boolean;
  label?: string;
}

export function AddressValidatedBadge({
  isValidated,
  label = 'Adresse validee',
}: AddressValidatedBadgeProps) {
  if (!isValidated) return null;

  return (
    <p className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
      <CheckCircle2 className="h-3.5 w-3.5" />
      {label}
    </p>
  );
}

function geolocationErrorMessage(error: GeolocationPositionError): string {
  switch (error.code) {
    case 1:
      return 'Permission de localisation refusee.';
    case 2:
      return 'Position indisponible actuellement.';
    case 3:
      return 'Le delai de geolocalisation a ete depasse.';
    default:
      return 'Impossible de recuperer votre position actuelle.';
  }
}

export function MapboxAddressAutocomplete({
  id,
  label,
  placeholder,
  value,
  iconColorClassName = 'text-green-600',
  allowCurrentLocation = false,
  externalError,
  isValidated = false,
  onLabelChange,
  onLocationSelect,
}: MapboxAddressAutocompleteProps) {
  const dropdownId = `${id}-suggestions`;
  const [isLocating, setIsLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);

  const { suggestions, isLoading, isEmpty, error } = useMapboxAutocomplete({
    query: value,
    minChars: 2,
    debounceMs: 250,
  });

  const {
    containerRef,
    setIsOpen,
    highlightedIndex,
    canShowDropdown,
    applySuggestion,
    onInputKeyDown,
  } = useAddressInput({
    query: value,
    suggestions,
    onApplySuggestion: (item: GeocodingSuggestion) => {
      onLabelChange(item.label);
      onLocationSelect({
        label: item.label,
        latitude: item.latitude,
        longitude: item.longitude,
      });
      setLocationError(null);
    },
  });

  const canUseCurrentLocation = useMemo(
    () => allowCurrentLocation,
    [allowCurrentLocation],
  );

  const requestCurrentPosition = () =>
    new Promise<GeolocationPosition>((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 0,
      });
    });

  const handleUseCurrentLocation = async () => {
    if (!canUseCurrentLocation || isLocating) return;

    if (typeof window === 'undefined' || !('geolocation' in navigator)) {
      setLocationError('La geolocalisation n est pas disponible sur cet appareil.');
      return;
    }

    if (!window.isSecureContext) {
      setLocationError('La geolocalisation requiert HTTPS ou localhost.');
      return;
    }

    setIsLocating(true);
    setLocationError(null);

    try {
      if ('permissions' in navigator && navigator.permissions?.query) {
        const permission = await navigator.permissions
          .query({ name: 'geolocation' as PermissionName })
          .catch(() => null);
        if (permission?.state === 'denied') {
          setLocationError('Autorise la localisation dans ton navigateur.');
          return;
        }
      }

      const position = await requestCurrentPosition();
      const latitude = Number(position.coords.latitude.toFixed(6));
      const longitude = Number(position.coords.longitude.toFixed(6));

      let labelFromMapbox = `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
      try {
        const reverse = await geocodingApi.reverse(latitude, longitude);
        if (typeof reverse === 'string' && reverse.trim()) {
          labelFromMapbox = reverse;
        }
      } catch {
        // fallback coordonnees si reverse geocoding indisponible
      }

      onLabelChange(labelFromMapbox);
      onLocationSelect({
        label: labelFromMapbox,
        latitude,
        longitude,
      });
      setLocationError(null);
      setIsOpen(false);
    } catch (errorValue) {
      if (
        typeof errorValue === 'object' &&
        errorValue !== null &&
        'code' in errorValue
      ) {
        setLocationError(geolocationErrorMessage(errorValue as GeolocationPositionError));
      } else {
        setLocationError('Impossible de recuperer votre position actuelle.');
      }
    } finally {
      setIsLocating(false);
    }
  };

  return (
    <div ref={containerRef}>
      <Label htmlFor={id}>{label}</Label>

      <div className="relative mt-2">
        <AddressInput
          id={id}
          dropdownId={dropdownId}
          placeholder={placeholder}
          value={value}
          iconColorClassName={iconColorClassName}
          isDropdownOpen={canShowDropdown}
          onFocus={() => {
            setIsOpen(true);
            setLocationError(null);
          }}
          onChange={(nextValue) => {
            onLabelChange(nextValue);
            onLocationSelect(null);
            setIsOpen(true);
            setLocationError(null);
          }}
          onKeyDown={onInputKeyDown}
        />

        {canShowDropdown && (
          <SuggestionsDropdown
            id={dropdownId}
            isLoading={isLoading}
            error={error}
            isEmpty={isEmpty}
            suggestions={suggestions}
            highlightedIndex={highlightedIndex}
            onPick={applySuggestion}
          />
        )}
      </div>

      {canUseCurrentLocation && (
        <AddressGeolocationButton
          isLocating={isLocating}
          onClick={() => void handleUseCurrentLocation()}
        />
      )}

      {(locationError || externalError) && (
        <p className="mt-1 text-xs text-red-600">{locationError || externalError}</p>
      )}

      <AddressValidatedBadge isValidated={isValidated} />
    </div>
  );
}


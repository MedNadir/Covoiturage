import type { MutableRefObject, RefObject } from 'react';
import { LocateFixed, Map, MapPin, PencilLine } from 'lucide-react';
import { Input } from '../ui/input';
import type { GeocodingSuggestion } from '../../lib/api/geocoding.api';
import type { SearchFieldTarget } from '../../hooks/useDashboardSearch';

interface DashboardSearchFieldProps {
  field: SearchFieldTarget;
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  inputRef: RefObject<HTMLInputElement | null>;
  blurTimeoutRef: MutableRefObject<number | null>;
  suggestions: GeocodingSuggestion[];
  isLoadingSuggestions: boolean;
  showSuggestions: boolean;
  setShowSuggestions: (value: boolean) => void;
  searchMenuField: SearchFieldTarget | null;
  setSearchMenuField: (value: SearchFieldTarget | null) => void;
  isLocating: boolean;
  onApplySuggestion: (field: SearchFieldTarget, suggestion: GeocodingSuggestion) => void;
  onUseCurrentLocation: (field: SearchFieldTarget) => void;
  onOpenMap: (field: SearchFieldTarget) => void;
  onFocusField: (field: SearchFieldTarget) => void;
}

export function DashboardSearchField({
  field,
  label,
  placeholder,
  value,
  onChange,
  inputRef,
  blurTimeoutRef,
  suggestions,
  isLoadingSuggestions,
  showSuggestions,
  setShowSuggestions,
  searchMenuField,
  setSearchMenuField,
  isLocating,
  onApplySuggestion,
  onUseCurrentLocation,
  onOpenMap,
  onFocusField,
}: DashboardSearchFieldProps) {
  const isEmpty = value.trim().length === 0;
  const showMenu = searchMenuField === field && isEmpty;
  const showList = showSuggestions && value.trim().length >= 2;

  const handleInteraction = () => {
    if (isEmpty) {
      setSearchMenuField(field);
      setShowSuggestions(false);
    } else {
      setSearchMenuField(null);
      setShowSuggestions(true);
    }
  };

  return (
    <div className="relative">
      <label className="mb-2 block text-sm font-medium text-gray-700">{label}</label>
      <div className="relative">
        <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-600" />
        <Input
          ref={inputRef}
          value={value}
          onClick={handleInteraction}
          onFocus={() => {
            if (blurTimeoutRef.current !== null) {
              window.clearTimeout(blurTimeoutRef.current);
              blurTimeoutRef.current = null;
            }
            handleInteraction();
          }}
          onBlur={() => {
            blurTimeoutRef.current = window.setTimeout(() => {
              setShowSuggestions(false);
              blurTimeoutRef.current = null;
            }, 150);
          }}
          onChange={(event) => {
            const nextValue = event.target.value;
            onChange(nextValue);
            if (nextValue.trim().length > 0) {
              setSearchMenuField(null);
              setShowSuggestions(true);
            } else {
              setSearchMenuField(field);
              setShowSuggestions(false);
            }
          }}
          placeholder={placeholder}
          className="h-11 rounded-xl border-emerald-200 bg-white pl-10 text-black shadow-sm focus-visible:border-emerald-500 focus-visible:ring-emerald-500/30"
        />
      </div>

      {showList && (
        <div
          className="absolute left-0 right-0 top-full z-30 mt-2 overflow-hidden rounded-xl border border-emerald-200 bg-white shadow-xl"
          onMouseDown={(event) => event.preventDefault()}
        >
          {isLoadingSuggestions && (
            <div className="px-3 py-2 text-sm text-gray-500">Recherche...</div>
          )}
          {!isLoadingSuggestions && suggestions.length === 0 && (
            <div className="px-3 py-2 text-sm text-gray-500">Aucune suggestion</div>
          )}
          {!isLoadingSuggestions &&
            suggestions.map((suggestion) => (
              <button
                key={`${suggestion.latitude}-${suggestion.longitude}-${suggestion.label}`}
                type="button"
                onClick={() => onApplySuggestion(field, suggestion)}
                className="flex w-full items-center px-3 py-2 text-left text-sm text-gray-700 transition-colors hover:bg-emerald-50"
              >
                {suggestion.label}
              </button>
            ))}
        </div>
      )}

      {showMenu && (
        <div className="absolute left-0 right-0 top-full z-30 mt-2 overflow-hidden rounded-xl border border-emerald-200 bg-white shadow-xl">
          <button
            type="button"
            onClick={() => onUseCurrentLocation(field)}
            className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-gray-700 transition-colors hover:bg-emerald-50"
          >
            <LocateFixed className="h-4 w-4 text-emerald-600" />
            {isLocating ? 'Localisation en cours...' : 'Utiliser ma localisation'}
          </button>
          <button
            type="button"
            onClick={() => {
              onOpenMap(field);
              setSearchMenuField(null);
            }}
            className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-gray-700 transition-colors hover:bg-emerald-50"
          >
            <Map className="h-4 w-4 text-emerald-600" />
            Rechercher sur la carte
          </button>
          <button
            type="button"
            onClick={() => {
              setSearchMenuField(null);
              onFocusField(field);
            }}
            className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-gray-700 transition-colors hover:bg-emerald-50"
          >
            <PencilLine className="h-4 w-4 text-emerald-600" />
            Écrire
          </button>
        </div>
      )}
    </div>
  );
}

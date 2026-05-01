import { useCallback, useState } from 'react';
import { toast } from 'sonner';
import { tripsApi } from '../lib/api/trips.api';
import type { PassengerRideCardDto } from '../lib/mappers/passenger-ride-card.mapper';
import { useDebouncedSuggestions } from './useDebouncedSuggestions';
import { useDashboardGeolocation } from './useDashboardGeolocation';
import { useDashboardMapDialog } from './useDashboardMapDialog';
import { useDashboardSearchMenu } from './useDashboardSearchMenu';

export type SearchFieldTarget = 'from' | 'to';
export type SearchSortOption = 'departure_asc' | 'price_asc' | 'price_desc';
export type SearchRadiusOption = 5 | 10 | 25;

type SearchCoordinates = { lat: number; lng: number };

interface UseDashboardSearchOptions {
  onResults: (rides: PassengerRideCardDto[]) => void;
}

export function useDashboardSearch({ onResults }: UseDashboardSearchOptions) {
  const [searchFrom, setSearchFrom] = useState('');
  const [searchTo, setSearchTo] = useState('');
  const [searchFromCoords, setSearchFromCoords] =
    useState<SearchCoordinates | null>(null);
  const [searchToCoords, setSearchToCoords] =
    useState<SearchCoordinates | null>(null);
  const [searchDate, setSearchDate] = useState('');
  const [searchSeats, setSearchSeats] = useState<number | ''>('');
  const [searchRadiusKm, setSearchRadiusKm] = useState<SearchRadiusOption>(10);
  const [searchSort, setSearchSort] = useState<SearchSortOption>('departure_asc');
  const [searchLoading, setSearchLoading] = useState(false);

  const menu = useDashboardSearchMenu({ setSearchFrom, setSearchTo });

  const { suggestions: fromSuggestions, isLoading: isLoadingFromSuggestions } =
    useDebouncedSuggestions(searchFrom);
  const { suggestions: toSuggestions, isLoading: isLoadingToSuggestions } =
    useDebouncedSuggestions(searchTo);

  const updateSearchFrom = useCallback((value: string) => {
    setSearchFrom(value);
    setSearchFromCoords(null);
  }, []);

  const updateSearchTo = useCallback((value: string) => {
    setSearchTo(value);
    setSearchToCoords(null);
  }, []);

  const applySuggestion = useCallback(
    (field: SearchFieldTarget, suggestion: { label: string; latitude: number; longitude: number }) => {
      menu.applySuggestion(field, suggestion);
      const coords = { lat: suggestion.latitude, lng: suggestion.longitude };
      if (field === 'from') {
        setSearchFromCoords(coords);
      } else {
        setSearchToCoords(coords);
      }
    },
    [menu],
  );

  const setFieldValue = useCallback(
    (
      field: SearchFieldTarget,
      value: string,
      coords?: SearchCoordinates | null,
    ) => {
      if (field === 'from') {
        setSearchFrom(value);
        setSearchFromCoords(coords ?? null);
      } else {
        setSearchTo(value);
        setSearchToCoords(coords ?? null);
      }
      menu.setSearchMenuField(null);
    },
    [menu],
  );

  const { isLocating, useCurrentLocation } = useDashboardGeolocation(setFieldValue);
  const {
    mapDialogField,
    setMapDialogField,
    mapPoint,
    isApplyingMapPoint,
    mapContainerRef,
    applyMapSelection,
  } = useDashboardMapDialog(setFieldValue);

  const performSearch = useCallback(async () => {
    setSearchLoading(true);
    try {
      const trimmedFrom = searchFrom.trim();
      const trimmedTo = searchTo.trim();
      const trimmedDate = searchDate.trim();
      const normalizedSeats =
        typeof searchSeats === 'number' && Number.isFinite(searchSeats) && searchSeats > 0
          ? searchSeats
          : undefined;
      const hasGeoFilters = Boolean(searchFromCoords || searchToCoords);

      const rides = await tripsApi.getDashboardTrips({
        from: trimmedFrom || undefined,
        to: trimmedTo || undefined,
        date: trimmedDate || undefined,
        departureLat: searchFromCoords?.lat,
        departureLng: searchFromCoords?.lng,
        destinationLat: searchToCoords?.lat,
        destinationLng: searchToCoords?.lng,
        radiusKm: hasGeoFilters ? searchRadiusKm : undefined,
        seatsMin: normalizedSeats,
        sort: searchSort,
        view: 'passenger',
      });
      onResults(rides as PassengerRideCardDto[]);
    } catch (error) {
      console.error(error);
      toast.error('Recherche impossible');
    } finally {
      setSearchLoading(false);
    }
  }, [
    searchDate,
    searchFrom,
    searchFromCoords,
    searchRadiusKm,
    searchSeats,
    searchSort,
    searchTo,
    searchToCoords,
    onResults,
  ]);

  return {
    searchFrom,
    setSearchFrom: updateSearchFrom,
    searchTo,
    setSearchTo: updateSearchTo,
    searchDate,
    setSearchDate,
    searchSeats,
    setSearchSeats,
    searchRadiusKm,
    setSearchRadiusKm,
    searchSort,
    setSearchSort,
    searchLoading,
    searchMenuField: menu.searchMenuField,
    setSearchMenuField: menu.setSearchMenuField,
    showFromSuggestions: menu.showFromSuggestions,
    setShowFromSuggestions: menu.setShowFromSuggestions,
    showToSuggestions: menu.showToSuggestions,
    setShowToSuggestions: menu.setShowToSuggestions,
    fromInputRef: menu.fromInputRef,
    toInputRef: menu.toInputRef,
    searchMenuContainerRef: menu.searchMenuContainerRef,
    fromBlurTimeoutRef: menu.fromBlurTimeoutRef,
    toBlurTimeoutRef: menu.toBlurTimeoutRef,
    applySuggestion,
    focusField: menu.focusField,
    fromSuggestions,
    toSuggestions,
    isLoadingFromSuggestions,
    isLoadingToSuggestions,
    isLocating,
    mapDialogField,
    setMapDialogField,
    mapPoint,
    isApplyingMapPoint,
    mapContainerRef,
    handleUseCurrentLocation: useCurrentLocation,
    handleApplyMapSelection: applyMapSelection,
    performSearch,
  };
}

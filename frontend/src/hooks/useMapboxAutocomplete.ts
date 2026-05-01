import { useEffect, useMemo, useState } from 'react';
import {
  geocodingApi,
  type GeocodingSuggestion,
} from '../lib/api/geocoding.api';
import { ApiError } from '../lib/api/client';

const LOCAL_FALLBACK_SUGGESTIONS: GeocodingSuggestion[] = [
  { label: 'Orleans, Ottawa, ON', latitude: 45.479, longitude: -75.486 },
  { label: 'Gatineau, QC', latitude: 45.476, longitude: -75.701 },
  { label: 'College La Cite, Ottawa, ON', latitude: 45.447, longitude: -75.631 },
  { label: 'Downtown Ottawa, ON', latitude: 45.4215, longitude: -75.6972 },
  { label: 'Kanata, Ottawa, ON', latitude: 45.308, longitude: -75.898 },
  { label: 'Barrhaven, Ottawa, ON', latitude: 45.269, longitude: -75.744 },
];

function getLocalFallbackSuggestions(query: string): GeocodingSuggestion[] {
  const lowered = query.toLowerCase();
  return LOCAL_FALLBACK_SUGGESTIONS.filter((item) =>
    item.label.toLowerCase().includes(lowered),
  ).slice(0, 6);
}

interface UseMapboxAutocompleteOptions {
  query: string;
  minChars?: number;
  debounceMs?: number;
}

export function useMapboxAutocomplete({
  query,
  minChars = 2,
  debounceMs = 250,
}: UseMapboxAutocompleteOptions) {
  const [suggestions, setSuggestions] = useState<GeocodingSuggestion[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const trimmedQuery = query.trim();

  useEffect(() => {
    if (trimmedQuery.length < minChars) {
      setSuggestions([]);
      setIsLoading(false);
      setError(null);
      return;
    }

    let active = true;
    const timeout = setTimeout(async () => {
      setIsLoading(true);
      setError(null);

      try {
        const results = await geocodingApi.suggest(trimmedQuery);
        if (active) {
          setSuggestions(
            results.length > 0
              ? results
              : getLocalFallbackSuggestions(trimmedQuery),
          );
        }
      } catch (errorValue) {
        if (active) {
          const fallback = getLocalFallbackSuggestions(trimmedQuery);
          setSuggestions(fallback);

          if (fallback.length > 0) {
            setError(null);
          } else if (
            errorValue instanceof ApiError &&
            errorValue.status === 429
          ) {
            setError('Trop de requetes, reessaie dans quelques secondes.');
          } else {
            setError('Impossible de charger les suggestions pour le moment.');
          }
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }, debounceMs);

    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [debounceMs, minChars, trimmedQuery]);

  const isEmpty = useMemo(() => {
    return (
      trimmedQuery.length >= minChars &&
      !isLoading &&
      !error &&
      suggestions.length === 0
    );
  }, [error, isLoading, minChars, suggestions.length, trimmedQuery.length]);

  return {
    suggestions,
    isLoading,
    isEmpty,
    error,
  };
}


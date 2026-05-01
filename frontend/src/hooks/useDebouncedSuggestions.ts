import { useEffect, useState } from 'react';
import { geocodingApi, type GeocodingSuggestion } from '../lib/api/geocoding.api';

const DEFAULT_DELAY_MS = 250;
const DEFAULT_LIMIT = 6;

export function useDebouncedSuggestions(
  query: string,
  delayMs: number = DEFAULT_DELAY_MS,
  limit: number = DEFAULT_LIMIT,
) {
  const [suggestions, setSuggestions] = useState<GeocodingSuggestion[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setIsLoading(false);
      return;
    }

    let active = true;
    const timeout = window.setTimeout(async () => {
      setIsLoading(true);
      try {
        const results = await geocodingApi.suggest(trimmed);
        if (!active) return;
        setSuggestions(results.slice(0, limit));
      } catch (error) {
        if (!active) return;
        console.error(error);
        setSuggestions([]);
      } finally {
        if (active) setIsLoading(false);
      }
    }, delayMs);

    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [query, delayMs, limit]);

  return { suggestions, isLoading };
}

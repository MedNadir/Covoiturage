import { useCallback, useEffect, useRef, useState } from 'react';
import type { GeocodingSuggestion } from '../lib/api/geocoding.api';
import type { SearchFieldTarget } from './useDashboardSearch';

interface UseDashboardSearchMenuOptions {
  setSearchFrom: (value: string) => void;
  setSearchTo: (value: string) => void;
}

export function useDashboardSearchMenu({
  setSearchFrom,
  setSearchTo,
}: UseDashboardSearchMenuOptions) {
  const [searchMenuField, setSearchMenuField] = useState<SearchFieldTarget | null>(null);
  const [showFromSuggestions, setShowFromSuggestions] = useState(false);
  const [showToSuggestions, setShowToSuggestions] = useState(false);

  const fromInputRef = useRef<HTMLInputElement | null>(null);
  const toInputRef = useRef<HTMLInputElement | null>(null);
  const searchMenuContainerRef = useRef<HTMLDivElement | null>(null);
  const fromBlurTimeoutRef = useRef<number | null>(null);
  const toBlurTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (searchMenuContainerRef.current?.contains(target)) return;
      setSearchMenuField(null);
      setShowFromSuggestions(false);
      setShowToSuggestions(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, []);

  useEffect(() => {
    return () => {
      if (fromBlurTimeoutRef.current !== null) window.clearTimeout(fromBlurTimeoutRef.current);
      if (toBlurTimeoutRef.current !== null) window.clearTimeout(toBlurTimeoutRef.current);
    };
  }, []);

  const focusField = useCallback((field: SearchFieldTarget) => {
    window.setTimeout(() => {
      if (field === 'from') fromInputRef.current?.focus();
      else toInputRef.current?.focus();
    }, 0);
  }, []);

  const applySuggestion = useCallback(
    (field: SearchFieldTarget, suggestion: GeocodingSuggestion) => {
      if (field === 'from') {
        setSearchFrom(suggestion.label);
        setShowFromSuggestions(false);
      } else {
        setSearchTo(suggestion.label);
        setShowToSuggestions(false);
      }
      setSearchMenuField(null);
    },
    [setSearchFrom, setSearchTo],
  );

  return {
    searchMenuField,
    setSearchMenuField,
    showFromSuggestions,
    setShowFromSuggestions,
    showToSuggestions,
    setShowToSuggestions,
    fromInputRef,
    toInputRef,
    searchMenuContainerRef,
    fromBlurTimeoutRef,
    toBlurTimeoutRef,
    focusField,
    applySuggestion,
  };
}

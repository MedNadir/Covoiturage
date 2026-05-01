import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import type { GeocodingSuggestion } from '../../lib/api/geocoding.api';

interface UseAddressInputArgs {
  query: string;
  suggestions: GeocodingSuggestion[];
  onApplySuggestion: (item: GeocodingSuggestion) => void;
}

export function useAddressInput({
  query,
  suggestions,
  onApplySuggestion,
}: UseAddressInputArgs) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);

  const canShowDropdown = useMemo(() => {
    return isOpen && query.trim().length >= 2;
  }, [isOpen, query]);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (!containerRef.current) return;
      if (containerRef.current.contains(event.target as Node)) return;
      setIsOpen(false);
      setHighlightedIndex(-1);
    };

    window.addEventListener('mousedown', handleOutsideClick);
    return () => {
      window.removeEventListener('mousedown', handleOutsideClick);
    };
  }, []);

  useEffect(() => {
    if (!canShowDropdown || suggestions.length === 0) {
      setHighlightedIndex(-1);
      return;
    }

    setHighlightedIndex((prev) => {
      if (prev < 0) return 0;
      if (prev >= suggestions.length) return suggestions.length - 1;
      return prev;
    });
  }, [canShowDropdown, suggestions.length]);

  const applySuggestion = (item: GeocodingSuggestion) => {
    onApplySuggestion(item);
    setIsOpen(false);
    setHighlightedIndex(-1);
  };

  const onInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!canShowDropdown || suggestions.length === 0) {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setHighlightedIndex((prev) => (prev >= suggestions.length - 1 ? 0 : prev + 1));
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlightedIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
      return;
    }

    if (event.key === 'Enter') {
      const fallback = suggestions[0];
      const selected = suggestions[highlightedIndex] || fallback;
      if (!selected) return;
      event.preventDefault();
      applySuggestion(selected);
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      setIsOpen(false);
      setHighlightedIndex(-1);
      return;
    }

    if (event.key === 'Tab') {
      setIsOpen(false);
      setHighlightedIndex(-1);
    }
  };

  return {
    containerRef,
    isOpen,
    setIsOpen,
    highlightedIndex,
    canShowDropdown,
    applySuggestion,
    onInputKeyDown,
  };
}


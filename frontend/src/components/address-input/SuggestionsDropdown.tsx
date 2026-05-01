import type { GeocodingSuggestion } from '../../lib/api/geocoding.api';

interface SuggestionsDropdownProps {
  id: string;
  isLoading: boolean;
  error: string | null;
  isEmpty: boolean;
  suggestions: GeocodingSuggestion[];
  highlightedIndex: number;
  onPick: (item: GeocodingSuggestion) => void;
}

export function SuggestionsDropdown({
  id,
  isLoading,
  error,
  isEmpty,
  suggestions,
  highlightedIndex,
  onPick,
}: SuggestionsDropdownProps) {
  return (
    <div
      id={id}
      role="listbox"
      className="absolute z-30 top-full mt-1 w-full overflow-y-auto rounded-md border border-border bg-card shadow-md max-h-56"
    >
      {isLoading && (
        <p className="px-3 py-2 text-sm text-muted-foreground">Recherche...</p>
      )}

      {!isLoading && error && (
        <p className="px-3 py-2 text-sm text-red-600">{error}</p>
      )}

      {!isLoading && !error && isEmpty && (
        <p className="px-3 py-2 text-sm text-muted-foreground">Aucun resultat</p>
      )}

      {!isLoading && !error &&
        suggestions.map((item, index) => {
          const isHighlighted = index === highlightedIndex;
          return (
            <button
              key={`${item.label}-${item.latitude}-${item.longitude}`}
              type="button"
              role="option"
              aria-selected={isHighlighted}
              className={`w-full px-3 py-2 text-left text-sm ${
                isHighlighted ? 'bg-muted' : 'hover:bg-muted'
              }`}
              onMouseDown={() => onPick(item)}
            >
              {item.label}
            </button>
          );
        })}
    </div>
  );
}


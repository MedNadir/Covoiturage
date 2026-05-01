import { Calendar, Search } from 'lucide-react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../ui/select';
import { DashboardSearchField } from './DashboardSearchField';
import type {
  useDashboardSearch,
  SearchSortOption,
  SearchRadiusOption,
} from '../../hooks/useDashboardSearch';

type DashboardSearchState = ReturnType<typeof useDashboardSearch>;

interface DashboardSearchFormProps {
  state: DashboardSearchState;
}

export function DashboardSearchForm({ state }: DashboardSearchFormProps) {
  return (
    <div
      ref={state.searchMenuContainerRef}
      className="rounded-2xl border border-white/70 bg-white/95 p-4 shadow-2xl backdrop-blur-md sm:p-6 lg:order-1"
    >
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <DashboardSearchField
          field="from"
          label="Départ"
          placeholder="Ex: Orléans, Gatineau..."
          value={state.searchFrom}
          onChange={state.setSearchFrom}
          inputRef={state.fromInputRef}
          blurTimeoutRef={state.fromBlurTimeoutRef}
          suggestions={state.fromSuggestions}
          isLoadingSuggestions={state.isLoadingFromSuggestions}
          showSuggestions={state.showFromSuggestions}
          setShowSuggestions={state.setShowFromSuggestions}
          searchMenuField={state.searchMenuField}
          setSearchMenuField={state.setSearchMenuField}
          isLocating={state.isLocating}
          onApplySuggestion={state.applySuggestion}
          onUseCurrentLocation={state.handleUseCurrentLocation}
          onOpenMap={state.setMapDialogField}
          onFocusField={state.focusField}
        />
        <DashboardSearchField
          field="to"
          label="Arrivée"
          placeholder="Ex: Collège La Cité"
          value={state.searchTo}
          onChange={state.setSearchTo}
          inputRef={state.toInputRef}
          blurTimeoutRef={state.toBlurTimeoutRef}
          suggestions={state.toSuggestions}
          isLoadingSuggestions={state.isLoadingToSuggestions}
          showSuggestions={state.showToSuggestions}
          setShowSuggestions={state.setShowToSuggestions}
          searchMenuField={state.searchMenuField}
          setSearchMenuField={state.setSearchMenuField}
          isLocating={state.isLocating}
          onApplySuggestion={state.applySuggestion}
          onUseCurrentLocation={state.handleUseCurrentLocation}
          onOpenMap={state.setMapDialogField}
          onFocusField={state.focusField}
        />
        <div>
          <label className="mb-2 block text-sm font-medium text-gray-700">Date</label>
          <div className="relative">
            <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-600" />
            <Input
              type="date"
              value={state.searchDate}
              onChange={(event) => state.setSearchDate(event.target.value)}
              className="h-11 rounded-xl border-emerald-200 bg-white pl-10 text-black shadow-sm focus-visible:border-emerald-500 focus-visible:ring-emerald-500/30"
            />
          </div>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
        <div>
          <label className="mb-2 block text-sm font-medium text-gray-700">
            Nombre de places
          </label>
          <Input
            type="number"
            min={1}
            max={16}
            value={state.searchSeats}
            onFocus={(event) => event.currentTarget.select()}
            onChange={(event) => {
              const rawValue = event.target.value.trim();
              if (rawValue === '') {
                state.setSearchSeats('');
                return;
              }

              const nextValue = Number.parseInt(rawValue, 10);
              if (Number.isFinite(nextValue) && nextValue > 0) {
                state.setSearchSeats(nextValue);
              }
            }}
            className="h-11 rounded-xl border-emerald-200 bg-white text-black shadow-sm focus-visible:border-emerald-500 focus-visible:ring-emerald-500/30"
          />
        </div>
        <div>
          <label className="mb-2 block text-sm font-medium text-gray-700">
            Rayon de recherche
          </label>
          <Select
            value={String(state.searchRadiusKm)}
            onValueChange={(value) =>
              state.setSearchRadiusKm(Number(value) as SearchRadiusOption)
            }
          >
            <SelectTrigger className="h-11 rounded-xl border-emerald-200 bg-white text-black shadow-sm focus-visible:border-emerald-500 focus-visible:ring-emerald-500/30">
              <SelectValue placeholder="Sélectionner un rayon" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="5">5 km</SelectItem>
              <SelectItem value="10">10 km (défaut)</SelectItem>
              <SelectItem value="25">25 km</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <label className="mb-2 block text-sm font-medium text-gray-700">
            Trier les résultats
          </label>
          <Select
            value={state.searchSort}
            onValueChange={(value) => state.setSearchSort(value as SearchSortOption)}
          >
            <SelectTrigger className="h-11 rounded-xl border-emerald-200 bg-white text-black shadow-sm focus-visible:border-emerald-500 focus-visible:ring-emerald-500/30">
              <SelectValue placeholder="Sélectionner un tri" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="departure_asc">Heure de départ (plus tôt)</SelectItem>
              <SelectItem value="price_asc">Prix croissant</SelectItem>
              <SelectItem value="price_desc">Prix décroissant</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <Button
        onClick={() => void state.performSearch()}
        disabled={state.searchLoading}
        className="mt-5 h-11 w-full rounded-xl bg-green-600 text-white shadow-lg shadow-green-700/20 hover:bg-green-700"
      >
        <Search className="mr-2 h-5 w-5" />
        {state.searchLoading ? 'Recherche...' : 'Rechercher un trajet'}
      </Button>
    </div>
  );
}

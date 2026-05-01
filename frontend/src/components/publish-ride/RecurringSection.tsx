import { Repeat2 } from 'lucide-react';
import { formatDateForDisplay, formatTimeForDisplay } from '../../lib/utils/date';

interface RecurringSectionProps {
  isRecurring: boolean;
  recurringDays: string[];
  generatedRecurringDates: string[];
  onRecurringChange: (value: boolean) => void;
  onToggleRecurringDay: (day: string) => void;
}

const DAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

export function RecurringSection({
  isRecurring,
  recurringDays,
  generatedRecurringDates,
  onRecurringChange,
  onToggleRecurringDay,
}: RecurringSectionProps) {
  return (
    <div className="rounded-xl border border-border bg-muted/20 p-4">
      <label className="flex items-center gap-3 text-foreground">
        <input
          type="checkbox"
          checked={isRecurring}
          onChange={(event) => {
            onRecurringChange(event.target.checked);
          }}
          className="h-5 w-5 rounded border-border"
        />
        <Repeat2 className="h-5 w-5 text-blue-600" />
        <span className="text-xl font-medium">Creer pour plusieurs jours</span>
      </label>

      {isRecurring && (
        <div className="mt-4">
          <p className="text-muted-foreground">
            Selectionnez les jours pour lesquels creer ce trajet :
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Un trajet sera cree pour chaque jour selectionne (pas de repetition hebdomadaire automatique).
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {DAYS.map((day) => {
              const selected = recurringDays.includes(day);
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => onToggleRecurringDay(day)}
                  className={`rounded-xl px-4 py-2 text-base font-medium transition ${
                    selected
                      ? 'bg-blue-600 text-white'
                      : 'border border-border bg-background text-foreground hover:bg-muted'
                  }`}
                >
                  {day}
                </button>
              );
            })}
          </div>

          {generatedRecurringDates.length > 0 && (
            <div className="mt-4 rounded-lg border border-blue-200 bg-blue-50 p-3">
              <p className="text-sm font-medium text-blue-900">
                {generatedRecurringDates.length} trajet
                {generatedRecurringDates.length > 1 ? 's' : ''} sera
                {generatedRecurringDates.length > 1 ? 'nt' : ''} cree
                {generatedRecurringDates.length > 1 ? 's' : ''}:
              </p>
              <div className="mt-2 space-y-1">
                {generatedRecurringDates.map((dateIso) => {
                  const dateStr = formatDateForDisplay(dateIso, 'fr-FR', {
                    weekday: 'short',
                    month: 'short',
                    day: 'numeric',
                  });
                  const timeStr = formatTimeForDisplay(dateIso, 'fr-FR', {
                    hour: '2-digit',
                    minute: '2-digit',
                  });
                  return (
                    <p key={dateIso} className="text-xs text-blue-800">
                      • {dateStr} a {timeStr}
                    </p>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}


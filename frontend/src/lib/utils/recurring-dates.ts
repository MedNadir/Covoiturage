import { createLocalDate } from './date';

/**
 * Mapping jours affichés (français) à numéros JS (0 = dimanche)
 */
export const DAY_NAME_TO_JS_DAY: Record<string, number> = {
  'Lun': 1, // Monday
  'Mar': 2, // Tuesday
  'Mer': 3, // Wednesday
  'Jeu': 4, // Thursday
  'Ven': 5, // Friday
  'Sam': 6, // Saturday
  'Dim': 0, // Sunday
};

/**
 * Mapping inverse : numéro JS à jour affichable (français)
 */
export const JS_DAY_TO_DAY_NAME: Record<number, string> = {
  0: 'Dim',
  1: 'Lun',
  2: 'Mar',
  3: 'Mer',
  4: 'Jeu',
  5: 'Ven',
  6: 'Sam',
};

/**
 * Genere une liste de dates ISO pour chaque jour selectionne.
 * Cree UN trajet par jour (selection multi-jours, pas de repetition hebdomadaire).
 *
 * Exemple: Date base = mercredi 2026-04-01, jours = [Lun, Mer, Ven]
 * Résultat:
 *   - Lun 2026-04-06 (lundi suivant)
 *   - Mer 2026-04-01 (la date de base elle-même)
 *   - Ven 2026-04-03 (vendredi de la même semaine)
 *
 * @param baseDate - Date initiale en format YYYY-MM-DD
 * @param baseTime - Heure initiale en format HH:mm
 * @param selectedDays - Jours de la semaine sélectionnés (ex: ['Lun', 'Mar', ...])
 * @returns Array de dates ISO 8601 triées (une date par jour sélectionné)
 */
export function generateMultiDayDates(
  baseDate: string,
  baseTime: string,
  selectedDays: string[],
): string[] {
  if (!baseDate || !baseTime || selectedDays.length === 0) {
    return [];
  }

  const jsTargetDays = selectedDays
    .map((day) => DAY_NAME_TO_JS_DAY[day])
    .filter((day) => day !== undefined);

  if (jsTargetDays.length === 0) {
    return [];
  }

  const baseDateTime = createLocalDate(baseDate, baseTime);
  if (Number.isNaN(baseDateTime.getTime())) {
    return [];
  }

  const result: Date[] = [];
  const baseDateJsDay = baseDateTime.getDay();

  // Pour chaque jour sélectionné, créer UN SEUL trajet
  for (const targetJsDay of jsTargetDays.sort()) {
    const date = new Date(baseDateTime);
    
    // Calculer la différence entre le jour cible et le jour de la base
    let dayDiff = targetJsDay - baseDateJsDay;
    
    // Si le jour cible est avant le jour de base dans la semaine courante,
    // le décaler à la semaine suivante
    if (dayDiff < 0) {
      dayDiff += 7;
    }
    
    // Ajouter le décalage de jour
    date.setDate(date.getDate() + dayDiff);
    date.setHours(baseDateTime.getHours(), baseDateTime.getMinutes(), 0, 0);
    
    result.push(date);
  }

  // Trier et retourner les ISO
  return result
    .sort((a, b) => a.getTime() - b.getTime())
    .map((date) => date.toISOString());
}

// Alias conserve pour compatibilite retroactive dans le code existant.
export const generateRecurringDates = generateMultiDayDates;


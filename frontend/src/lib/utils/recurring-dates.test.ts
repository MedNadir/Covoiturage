import { describe, expect, it } from 'vitest';
import {
  DAY_NAME_TO_JS_DAY,
  JS_DAY_TO_DAY_NAME,
  generateMultiDayDates,
  generateRecurringDates,
} from './recurring-dates';

describe('recurring-dates', () => {
  it('retourne une liste vide quand les entrees minimales sont absentes', () => {
    expect(generateMultiDayDates('', '08:00', ['Lun'])).toEqual([]);
    expect(generateMultiDayDates('2026-04-01', '', ['Lun'])).toEqual([]);
    expect(generateMultiDayDates('2026-04-01', '08:00', [])).toEqual([]);
  });

  it('remonte une erreur explicite pour une date invalide', () => {
    expect(() => generateMultiDayDates('invalid-date', '08:00', ['Lun'])).toThrow(
      'Invalid local date/time: invalid-date 08:00',
    );
  });

  it('genere une date par jour selectionne, triee, en conservant l heure locale', () => {
    const output = generateMultiDayDates('2026-04-01', '12:15', ['Lun', 'Mer', 'Ven']);

    expect(output).toHaveLength(3);

    const parsed = output.map((iso) => new Date(iso));
    const sorted = [...parsed].sort((a, b) => a.getTime() - b.getTime());

    expect(parsed.map((d) => d.getTime())).toEqual(sorted.map((d) => d.getTime()));
    expect(parsed.map((d) => d.getDay())).toEqual([3, 5, 1]);
    expect(parsed.every((d) => d.getHours() === 12 && d.getMinutes() === 15)).toBe(true);
  });

  it('positionne un jour anterieur de la semaine sur la semaine suivante', () => {
    const output = generateMultiDayDates('2026-04-01', '09:00', ['Lun']); // base mercredi
    expect(output).toHaveLength(1);

    const generated = new Date(output[0]);

    expect(generated.getDay()).toBe(1);
    expect(generated.getDate()).toBeGreaterThan(1);
  });

  it('conserve un alias retrocompatible', () => {
    expect(generateRecurringDates).toBe(generateMultiDayDates);
    expect(DAY_NAME_TO_JS_DAY.Lun).toBe(1);
    expect(JS_DAY_TO_DAY_NAME[0]).toBe('Dim');
  });
});

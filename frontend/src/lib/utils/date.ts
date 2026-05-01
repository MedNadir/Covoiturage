export type DateParts = {
  year: number;
  monthIndex: number;
  day: number;
};

const WEEK_DAYS_FR = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'] as const;

function parseYyyyMmDd(value: string): DateParts | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return null;
  }
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  return { year, monthIndex: month - 1, day };
}

function parseHhMm(value: string): { hour: number; minute: number } | null {
  const match = /^(\d{2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;

  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    return null;
  }

  return { hour, minute };
}

/**
 * Construit une Date locale fiable a partir d'un couple date+heure.
 * Evite les interpretations implicites de fuseau sur les chaines ISO partielles.
 */
export function createLocalDate(dateYmd: string, timeHm: string = '00:00'): Date {
  const parsedDate = parseYyyyMmDd(dateYmd);
  const parsedTime = parseHhMm(timeHm);

  if (!parsedDate || !parsedTime) {
    throw new Error(`Invalid local date/time: ${dateYmd} ${timeHm}`);
  }

  return new Date(
    parsedDate.year,
    parsedDate.monthIndex,
    parsedDate.day,
    parsedTime.hour,
    parsedTime.minute,
    0,
    0,
  );
}

export function toIsoFromLocal(dateYmd: string, timeHm: string = '00:00'): string {
  return createLocalDate(dateYmd, timeHm).toISOString();
}

export function toDateInputValue(dateIso?: string): string {
  const date = dateIso ? new Date(dateIso) : new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function toTimeInputValue(dateIso?: string): string {
  const date = dateIso ? new Date(dateIso) : new Date();
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function formatDateForDisplay(
  isoDate: string,
  locale: string = 'fr-CA',
  options: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: '2-digit' },
): string {
  return new Intl.DateTimeFormat(locale, options).format(new Date(isoDate));
}

export function formatTimeForDisplay(
  isoDate: string,
  locale: string = 'fr-CA',
  options: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit', hour12: false },
): string {
  return new Intl.DateTimeFormat(locale, options).format(new Date(isoDate));
}

export function getWeekDayFrFromIso(isoDate: string): (typeof WEEK_DAYS_FR)[number] {
  return WEEK_DAYS_FR[new Date(isoDate).getDay()];
}

/**
 * Offset en minutes pour une date locale (utile pour que le backend filtre
 * les jours selon le fuseau utilisateur au lieu d'un jour UTC strict).
 */
export function getTimezoneOffsetMinutesForDate(dateYmd?: string): number {
  if (!dateYmd) {
    return new Date().getTimezoneOffset();
  }

  try {
    // Midi local evite les cas limites autour du changement d'heure a minuit.
    return createLocalDate(dateYmd, '12:00').getTimezoneOffset();
  } catch {
    return new Date().getTimezoneOffset();
  }
}

/**
 * Retourne les offsets (minutes) au debut et a la fin d'une journee locale.
 * Permet de couvrir les jours de changement d'heure (DST 23h/25h).
 */
export function getTimezoneOffsetRangeForDate(dateYmd: string): {
  start: number;
  end: number;
} {
  const start = createLocalDate(dateYmd, '00:00').getTimezoneOffset();
  const end = createLocalDate(dateYmd, '23:59').getTimezoneOffset();
  return { start, end };
}


/**
 * Coordinate validation utilities for frontend
 * Ensures strict validation of latitude/longitude values
 */

/**
 * Checks if a value is a valid latitude
 * Must be a finite number between -90 and 90
 */
export function isValidLatitude(value: unknown): boolean {
  // Must be a number
  if (typeof value !== 'number') {
    return false;
  }

  // Must be finite (not NaN, not Infinity, not -Infinity)
  if (!Number.isFinite(value)) {
    return false;
  }

  // Must be within valid latitude range
  return value >= -90 && value <= 90;
}

/**
 * Checks if a value is a valid longitude
 * Must be a finite number between -180 and 180
 */
export function isValidLongitude(value: unknown): boolean {
  // Must be a number
  if (typeof value !== 'number') {
    return false;
  }

  // Must be finite (not NaN, not Infinity, not -Infinity)
  if (!Number.isFinite(value)) {
    return false;
  }

  // Must be within valid longitude range
  return value >= -180 && value <= 180;
}

/**
 * Validates both latitude and longitude for a location
 * Returns error message if invalid, or null if valid
 */
export function validateCoordinates(
  lat: unknown,
  lng: unknown,
  context: 'departure' | 'arrival' = 'departure',
): string | null {
  // Check if values are provided
  if (lat === undefined || lat === null || lng === undefined || lng === null) {
    const locationName =
      context === 'departure' ? 'point de départ' : "point d'arrivée";
    return `Veuillez sélectionner le ${locationName}`;
  }

  // Check latitude
  if (!isValidLatitude(lat)) {
    return `Latitude du ${context === 'departure' ? 'départ' : 'point d\'arrivée'} invalide`;
  }

  // Check longitude
  if (!isValidLongitude(lng)) {
    return `Longitude du ${context === 'departure' ? 'départ' : 'point d\'arrivée'} invalide`;
  }

  // All valid
  return null;
}

/**
 * Validates coordinates and throws an error if invalid
 * Use this when you need to stop execution on invalid coordinates
 */
export function validateCoordinatesStrict(
  lat: unknown,
  lng: unknown,
  context: 'departure' | 'arrival' = 'departure',
): void {
  const error = validateCoordinates(lat, lng, context);
  if (error) {
    throw new Error(error);
  }
}

/**
 * Safely parses a number string to a coordinate value
 * Returns the parsed number if valid, or null if invalid
 */
export function parseCoordinate(value: string | number | undefined): number | null {
  if (value === undefined || value === null) {
    return null;
  }

  const num = typeof value === 'string' ? parseFloat(value) : value;

  // Check if the result is a valid number
  if (!Number.isFinite(num)) {
    return null;
  }

  return num;
}

/**
 * Safe coordinate rounding to prevent floating point issues
 * Rounds to 6 decimal places (about 11cm precision)
 */
export function roundCoordinate(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.round(value * 1_000_000) / 1_000_000;
}

/**
 * Ensures coordinates are within valid bounds
 * Clamps values to valid ranges
 */
export function clampCoordinates(
  lat: number,
  lng: number,
): { lat: number; lng: number } {
  return {
    lat: Math.max(-90, Math.min(90, lat)),
    lng: Math.max(-180, Math.min(180, lng)),
  };
}


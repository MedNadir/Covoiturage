import { apiRequest } from './client';

type LngLatCoordinate = [number, number];

export interface RouteSummaryResponse {
  distance: number;
  duration: number;
}

export interface RouteGeometryResponse {
  type: 'LineString';
  coordinates: LngLatCoordinate[];
}

function isCoordinate(value: unknown): value is LngLatCoordinate {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    typeof value[0] === 'number' &&
    Number.isFinite(value[0]) &&
    typeof value[1] === 'number' &&
    Number.isFinite(value[1])
  );
}

function isRouteSummaryResponse(value: unknown): value is RouteSummaryResponse {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const candidate = value as Partial<RouteSummaryResponse>;
  return (
    typeof candidate.distance === 'number' &&
    Number.isFinite(candidate.distance) &&
    typeof candidate.duration === 'number' &&
    Number.isFinite(candidate.duration)
  );
}

function isRouteGeometryResponse(
  value: unknown,
): value is RouteGeometryResponse {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const candidate = value as Partial<RouteGeometryResponse>;
  return (
    candidate.type === 'LineString' &&
    Array.isArray(candidate.coordinates) &&
    candidate.coordinates.every(isCoordinate)
  );
}

export const mapboxApi = {
  async getRouteSummary(
    departureLat: number,
    departureLng: number,
    arrivalLat: number,
    arrivalLng: number,
  ): Promise<RouteSummaryResponse | null> {
    try {
      const params = new URLSearchParams({
        departureLat: departureLat.toString(),
        departureLng: departureLng.toString(),
        arrivalLat: arrivalLat.toString(),
        arrivalLng: arrivalLng.toString(),
      });

      const response = await apiRequest(
        `/geocoding/route?${params}`,
        { method: 'GET' },
      );

      return isRouteSummaryResponse(response) ? response : null;
    } catch (error) {
      console.error('Failed to get route summary:', error);
      return null;
    }
  },

  async getRouteGeometry(
    departureLat: number,
    departureLng: number,
    arrivalLat: number,
    arrivalLng: number,
  ): Promise<RouteGeometryResponse | null> {
    try {
      const params = new URLSearchParams({
        departureLat: departureLat.toString(),
        departureLng: departureLng.toString(),
        arrivalLat: arrivalLat.toString(),
        arrivalLng: arrivalLng.toString(),
      });

      const response = await apiRequest(
        `/geocoding/geometry?${params}`,
        { method: 'GET' },
      );

      return isRouteGeometryResponse(response) ? response : null;
    } catch (error) {
      console.error('Failed to get route geometry:', error);
      return null;
    }
  },

};


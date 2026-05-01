import { apiRequest } from './client';

export interface GeocodingSuggestion {
  label: string;
  latitude: number;
  longitude: number;
}

export const geocodingApi = {
  suggest(query: string) {
    const rendered = encodeURIComponent(query.trim());
    return apiRequest<GeocodingSuggestion[]>(`/geocoding/suggest?q=${rendered}`);
  },

  reverse(latitude: number, longitude: number) {
    return apiRequest<string>(`/geocoding/reverse?lat=${latitude}&lon=${longitude}`);
  },
};


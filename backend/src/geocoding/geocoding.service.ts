import { Inject, Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type Redis from 'ioredis';
import {
  CircuitBreaker,
  CircuitBreakerOpenError,
} from '../common/resilience/circuit-breaker';
import { REDIS } from '../redis/redis.module';

export type SuggestionResult = {
  label: string;
  latitude: number;
  longitude: number;
};

type CacheEntry<T> = {
  expiresAt: number;
  value: T;
};

type MapboxFeature = {
  place_name?: string;
  text?: string;
  center?: [number, number];
  geometry?: {
    coordinates?: [number, number];
  };
};

type MapboxGeocodingResponse = {
  features?: MapboxFeature[];
};

type MapboxDirectionsResponse = {
  routes?: { geometry?: Prisma.InputJsonValue }[];
};

type NominatimSearchItem = {
  display_name?: string;
  lat?: string;
  lon?: string;
};

type NominatimReverseResponse = {
  display_name?: string;
};

const FETCH_TIMEOUT_MS = 8000;
const FETCH_MAX_RETRIES = 3;
const MEMORY_CACHE_MAX_ENTRIES = 1000;

@Injectable()
/**
 * GeocodingService
 *
 * Rôle :
 *   Proxy backend des APIs de géocodage. Centralise les appels :
 *   - Mapbox (autocomplete, reverse geocoding, directions, static maps)
 *   - Fallback Nominatim (OSM) si Mapbox est indisponible
 *
 * Pourquoi un proxy backend :
 *   - Les tokens Mapbox/OSM ne fuitent jamais côté frontend.
 *   - Caching agressif (mémoire + Redis) → réduit la facture d'API.
 *   - Circuit breaker (`mapboxBreaker`) qui ouvre après N échecs et
 *     bascule sur Nominatim sans bloquer l'utilisateur.
 *
 * Points d'attention :
 *   - Validation des coordonnées (lat/lng) côté DTO en amont.
 *   - Toutes les requêtes externes ont un timeout court pour ne pas
 *     bloquer le thread Node si Mapbox tarde.
 */
export class GeocodingService {
  private readonly logger = new Logger(GeocodingService.name);
  private readonly mapboxBreaker = new CircuitBreaker('mapbox', {
    failureThreshold: 5,
    cooldownMs: 30_000,
  });
  // LRU simple: l'ordre d'insertion d'un Map JS reflete l'ordre d'acces
  // si on supprime + reinsere a chaque hit. Eviction quand >= MAX.
  private readonly memoryCache = new Map<
    string,
    CacheEntry<SuggestionResult[] | string>
  >();

  constructor(@Inject(REDIS) private readonly redis?: Redis) {}

  async suggest(query: string): Promise<SuggestionResult[]> {
    const trimmed = query.trim();
    if (trimmed.length < 2) return [];

    const cacheKey = `suggest:${trimmed.toLowerCase()}`;
    const cached = await this.getCached<SuggestionResult[]>(cacheKey);
    if (cached) return cached;

    const token = this.getMapboxToken();
    if (!token) {
      const nominatimResults = await this.suggestWithNominatim(trimmed);
      await this.setCached(cacheKey, nominatimResults);
      return nominatimResults;
    }

    const encodedQuery = encodeURIComponent(trimmed);
    const url =
      `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodedQuery}.json` +
      `?access_token=${token}&language=fr&country=ca&limit=8`;

    const payload = await this.fetchMapboxJsonWithTimeout<MapboxGeocodingResponse>(url);

    const results: SuggestionResult[] = [];
    if (payload?.features?.length) {
      for (const feature of payload.features) {
        const coordinates = feature.center ?? feature.geometry?.coordinates;
        const longitude = coordinates?.[0];
        const latitude = coordinates?.[1];
        const label = feature.place_name?.trim() || feature.text?.trim();

        if (
          !label ||
          latitude === undefined ||
          longitude === undefined ||
          !Number.isFinite(latitude) ||
          !Number.isFinite(longitude)
        ) {
          continue;
        }

        results.push({
          label,
          latitude,
          longitude,
        });
      }
    }

    const dedupedMapbox = Array.from(
      new Map(results.map((item) => [item.label, item])).values(),
    ).slice(0, 8);

    if (dedupedMapbox.length > 0) {
      await this.setCached(cacheKey, dedupedMapbox);
      return dedupedMapbox;
    }

    const nominatimResults = await this.suggestWithNominatim(trimmed);
    await this.setCached(cacheKey, nominatimResults);
    return nominatimResults;
  }

  async reverse(longitude: number, latitude: number): Promise<string> {
    const cacheKey = `reverse:${latitude.toFixed(5)}:${longitude.toFixed(5)}`;
    const cached = await this.getCached<string>(cacheKey);
    if (cached) return cached;

    const token = this.getMapboxToken();
    if (!token) {
      const nominatimLabel = await this.reverseWithNominatim(latitude, longitude);
      const fallback = nominatimLabel || `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
      await this.setCached(cacheKey, fallback);
      return fallback;
    }

    const url =
      `https://api.mapbox.com/geocoding/v5/mapbox.places/${longitude},${latitude}.json` +
      `?access_token=${token}&language=fr&country=ca&limit=1`;

    const payload = await this.fetchMapboxJsonWithTimeout<MapboxGeocodingResponse>(url);
    const label = payload?.features?.[0]?.place_name?.trim();
    if (label) {
      await this.setCached(cacheKey, label);
      return label;
    }

    const nominatimLabel = await this.reverseWithNominatim(latitude, longitude);
    const fallback = nominatimLabel || `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
    await this.setCached(cacheKey, fallback);
    return fallback;
  }

  async getRouteGeometry(
    departureLng: number,
    departureLat: number,
    destinationLng: number,
    destinationLat: number,
  ): Promise<Prisma.InputJsonValue> {
    const token = this.getMapboxToken();
    if (!token) {
      this.logger.warn('Mapbox token not configured for directions');
      return {};
    }

    const coords = `${departureLng},${departureLat};${destinationLng},${destinationLat}`;
    const url =
      `https://api.mapbox.com/directions/v5/mapbox/driving/${coords}` +
      `?geometries=geojson&overview=full&access_token=${token}`;

    const payload = await this.fetchMapboxJsonWithTimeout<MapboxDirectionsResponse>(url);
    return payload?.routes?.[0]?.geometry ?? {};
  }

  async getStaticMapUrl(
    departureLng: number,
    departureLat: number,
    destinationLng: number,
    destinationLat: number,
  ): Promise<string> {
    const token = this.getMapboxToken();
    if (!token) {
      this.logger.warn('Mapbox token not configured for static map');
      return '';
    }

    const width = 600;
    const height = 400;
    const padding = 50;

    // Calculate center and zoom for bbox
    const minLng = Math.min(departureLng, destinationLng);
    const maxLng = Math.max(departureLng, destinationLng);
    const minLat = Math.min(departureLat, destinationLat);
    const maxLat = Math.max(departureLat, destinationLat);

    const center = [
      (minLng + maxLng) / 2,
      (minLat + maxLat) / 2,
    ];

    // Estimate zoom level based on bbox
    const lngDelta = maxLng - minLng;
    const latDelta = maxLat - minLat;
    const maxDelta = Math.max(lngDelta, latDelta);
    const zoom = Math.max(8, Math.min(18, 21 - Math.log2(maxDelta * 111)));

    // Build markers
    const startMarker = `pin-s+16a34a(${departureLng},${departureLat})`;
    const endMarker = `pin-s+dc2626(${destinationLng},${destinationLat})`;

    // Build static map URL
    const url =
      `https://api.mapbox.com/styles/v1/mapbox/streets-v12/static/` +
      `${startMarker},${endMarker}/${center[0]},${center[1]},${Math.round(zoom)}/` +
      `${width}x${height}` +
      `?access_token=${token}`;

    return url;
  }

  private getMapboxToken(): string | null {
    const token = process.env.MAPBOX_TOKEN?.trim();
    return token ? token : null;
  }

  private async fetchMapboxJsonWithTimeout<T>(
    url: string,
  ): Promise<T | null> {
    try {
      return await this.mapboxBreaker.exec(() =>
        this.doFetchMapboxJson<T>(url),
      );
    } catch (err) {
      if (err instanceof CircuitBreakerOpenError) {
        this.logger.warn('mapbox_circuit_open_short_circuit');
        return null;
      }
      throw err;
    }
  }

  private async doFetchMapboxJson<T>(url: string): Promise<T | null> {
    const retryDelays = [0, 400, 1200];
    let lastError: Error | null = null;

    for (let attempt = 0; attempt < FETCH_MAX_RETRIES; attempt++) {
      const delay = retryDelays[attempt] ?? 0;

      if (delay > 0) {
        await new Promise((resolve) => setTimeout(resolve, delay));
      }

      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

        const response = await fetch(url, {
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        });

        clearTimeout(timeoutId);

        if (response.ok) {
          return (await response.json()) as T;
        }

        if (response.status !== 429 && response.status < 500) {
          this.logger.warn(
            `Mapbox returned ${response.status}, not retrying`,
          );
          return null;
        }

        this.logger.debug(
          `Mapbox returned ${response.status}, retrying (attempt ${attempt + 1}/${FETCH_MAX_RETRIES})`,
        );
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        if (lastError.name === 'AbortError') {
          this.logger.warn(
            `Mapbox fetch timeout after ${FETCH_TIMEOUT_MS}ms (attempt ${attempt + 1}/${FETCH_MAX_RETRIES})`,
          );
        } else {
          this.logger.warn(
            `Mapbox fetch error: ${lastError.message} (attempt ${attempt + 1}/${FETCH_MAX_RETRIES})`,
          );
        }
      }
    }

    this.logger.warn('Mapbox request failed after all retries');
    // Throw pour que le circuit-breaker comptabilise l'echec.
    throw lastError ?? new Error('mapbox_unreachable');
  }

  private async suggestWithNominatim(query: string): Promise<SuggestionResult[]> {
    const encodedQuery = encodeURIComponent(query);
    const url =
      'https://nominatim.openstreetmap.org/search' +
      `?q=${encodedQuery}&format=jsonv2&addressdetails=0&limit=8&countrycodes=ca`;

    const payload = await this.fetchNominatimJsonWithTimeout<NominatimSearchItem[]>(url);
    if (!Array.isArray(payload) || payload.length === 0) {
      return [];
    }

    const results: SuggestionResult[] = [];
    for (const item of payload) {
      const label = item.display_name?.trim();
      const latitude = Number(item.lat);
      const longitude = Number(item.lon);

      if (
        !label ||
        !Number.isFinite(latitude) ||
        !Number.isFinite(longitude)
      ) {
        continue;
      }

      results.push({
        label,
        latitude,
        longitude,
      });
    }

    return Array.from(new Map(results.map((item) => [item.label, item])).values()).slice(0, 8);
  }

  private async reverseWithNominatim(latitude: number, longitude: number): Promise<string | null> {
    const url =
      'https://nominatim.openstreetmap.org/reverse' +
      `?lat=${latitude}&lon=${longitude}&format=jsonv2&addressdetails=0`;

    const payload = await this.fetchNominatimJsonWithTimeout<NominatimReverseResponse>(url);
    const label = payload?.display_name?.trim();
    return label || null;
  }

  private async fetchNominatimJsonWithTimeout<T>(url: string): Promise<T | null> {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

      const response = await fetch(url, {
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          'User-Agent': 'covoiturage-local/1.0 (dev)',
        },
      });

      clearTimeout(timeoutId);
      if (!response.ok) {
        this.logger.warn(`Nominatim returned ${response.status}`);
        return null;
      }

      return (await response.json()) as T;
    } catch (error) {
      if (error instanceof Error) {
        this.logger.warn(`Nominatim fetch error: ${error.message}`);
      }
      return null;
    }
  }

  private getMemoryCached<T>(key: string): T | null {
    const entry = this.memoryCache.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      this.memoryCache.delete(key);
      return null;
    }
    // Promotion LRU: re-inserer pour passer en queue (most-recent).
    this.memoryCache.delete(key);
    this.memoryCache.set(key, entry);
    return entry.value as T;
  }

  private setMemoryCached<T>(key: string, value: T): void {
    if (this.memoryCache.has(key)) {
      this.memoryCache.delete(key);
    } else if (this.memoryCache.size >= MEMORY_CACHE_MAX_ENTRIES) {
      // Eviction LRU: supprimer la plus vieille entree (premiere inseree).
      const oldestKey = this.memoryCache.keys().next().value;
      if (oldestKey !== undefined) {
        this.memoryCache.delete(oldestKey);
      }
    }
    this.memoryCache.set(key, {
      value: value as SuggestionResult[] | string,
      expiresAt: Date.now() + 5 * 60 * 1000,
    });
  }

  private async getCached<T>(key: string): Promise<T | null> {
    if (this.redis) {
      try {
        const raw = await this.redis.get(`geo:cache:${key}`);
        if (raw) {
          return JSON.parse(raw) as T;
        }
      } catch (error) {
        this.logger.debug('Redis cache miss or error, using memory cache');
      }
    }

    return this.getMemoryCached<T>(key);
  }

  private async setCached<T>(key: string, value: T): Promise<void> {
    if (this.redis) {
      try {
        await this.redis.set(
          `geo:cache:${key}`,
          JSON.stringify(value),
          'EX',
          5 * 60,
        );
      } catch (error) {
        this.logger.debug('Redis cache set failed, using memory cache only');
      }
    }

    this.setMemoryCached(key, value);
  }
  async getRoute(
    departureLat: number,
    departureLng: number,
    arrivalLat: number,
    arrivalLng: number,
  ): Promise<{ distance: number; duration: number } | null> {
    if (
      !Number.isFinite(departureLat) ||
      !Number.isFinite(departureLng) ||
      !Number.isFinite(arrivalLat) ||
      !Number.isFinite(arrivalLng)
    ) {
      return null;
    }

    const token = this.getMapboxToken();
    if (!token) {
      this.logger.warn('Mapbox token not configured');
      return null;
    }

    const coords = `${departureLng},${departureLat};${arrivalLng},${arrivalLat}`;

    const url =
      `https://api.mapbox.com/directions/v5/mapbox/driving/${coords}` +
      `?access_token=${token}&overview=false`;

    const payload = await this.fetchMapboxJsonWithTimeout<any>(url);

    const route = payload?.routes?.[0];

    if (!route || !route.distance || !route.duration) {
      return null;
    }

    return {
      distance: Math.round((route.distance / 1000) * 10) / 10,
      duration: Math.round(route.duration),
    };
  }

  async getMapTile(
    z: number,
    x: number,
    y: number,
  ): Promise<{
    buffer: Buffer;
    contentType: string;
    cacheControl: string;
  } | null> {
    const token = this.getMapboxToken();
    if (!token) {
      this.logger.warn('Mapbox token not configured for map tiles');
      return null;
    }

    const url =
      `https://api.mapbox.com/styles/v1/mapbox/streets-v12/tiles/256/${z}/${x}/${y}` +
      `?access_token=${token}`;

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

      const response = await fetch(url, {
        signal: controller.signal,
        headers: {
          Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
        },
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        this.logger.warn(`Mapbox tile request failed with ${response.status}`);
        return null;
      }

      const arrayBuffer = await response.arrayBuffer();
      return {
        buffer: Buffer.from(arrayBuffer),
        contentType: response.headers.get('content-type') ?? 'image/png',
        cacheControl:
          response.headers.get('cache-control') ?? 'public, max-age=300',
      };
    } catch (error) {
      if (error instanceof Error) {
        this.logger.warn(`Mapbox tile fetch error: ${error.message}`);
      }
      return null;
    }
  }

}

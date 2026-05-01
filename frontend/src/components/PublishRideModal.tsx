import { useState, useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useApp } from '../contexts/AppContext';
import { useAuth } from '../contexts/AuthContext';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Textarea } from './ui/textarea';
import { Checkbox } from './ui/checkbox';
import {
  X,
  MapPin,
  Calendar,
  Clock,
  Users,
  DollarSign,
  Repeat,
  Navigation,
  Locate,
  Map,
  PencilLine,
  Loader2,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  tripsApi,
  type TripFormPayload,
  type UpdateTripPayload,
} from '../lib/api/trips.api';
import {
  isValidLatitude,
  isValidLongitude,
} from '../lib/utils/coordinate-validation';
import { geocodingApi } from '../lib/api/geocoding.api';
import {
  mapboxApi,
  type RouteGeometryResponse,
  type RouteSummaryResponse,
} from '../lib/api/mapbox.api';
import { safeStorage } from '../lib/safeStorage';
import { API_BASE_URL } from '../lib/config';
import {
  ARRIVAL_MARKER_ICON,
  DEPARTURE_MARKER_ICON,
} from '../lib/map/markers';

interface PublishRideModalProps {
  onClose: () => void;
  editMode?: boolean;
  rideData?: any;
  tripId?: string;
}

interface Location {
  name: string;
  lat: number;
  lng: number;
}

interface GeocodingSuggestion {
  id: string;
  name: string;
  place_name: string;
  center: [number, number];
  geometry: {
    type: string;
    coordinates: [number, number];
  };
}

const MAPBOX_PROXY_TILE_URL = `${API_BASE_URL}/geocoding/tiles/{z}/{x}/{y}`;
const MAPBOX_TILE_ATTRIBUTION =
  '&copy; <a href="https://www.mapbox.com/about/maps/">Mapbox</a> &copy; OpenStreetMap';

function normalizeLocationLabel(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

function buildNormalizedLocation(name: string, lat: number, lng: number): Location {
  const normalizedName = normalizeLocationLabel(name);
  const latitude = Number(lat);
  const longitude = Number(lng);
  return {
    name:
      normalizedName || `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`,
    lat: latitude,
    lng: longitude,
  };
}

function isLocationStructurallyValid(location: Location | null): location is Location {
  return Boolean(
    location &&
      typeof location.name === 'string' &&
      normalizeLocationLabel(location.name).length > 0 &&
      Number.isFinite(location.lat) &&
      Number.isFinite(location.lng),
  );
}

function isLocationLabelAligned(location: Location | null, label: string): boolean {
  if (!isLocationStructurallyValid(location)) {
    return false;
  }

  return (
    normalizeLocationLabel(location.name) === normalizeLocationLabel(label)
  );
}

async function fetchGeocodingSuggestions(
  query: string,
): Promise<GeocodingSuggestion[]> {
  if (!query.trim()) return [];

  try {
    const suggestions = await geocodingApi.suggest(query);

    return suggestions.map((s) => ({
      id: `${s.latitude},${s.longitude}`,
      name: s.label,
      place_name: s.label,
      center: [s.longitude, s.latitude] as [number, number],
      geometry: {
        type: 'Point' as const,
        coordinates: [s.longitude, s.latitude] as [number, number],
      },
    }));
  } catch (error) {
    console.error('Geocoding error:', error);
    return [];
  }
}

async function reverseGeocode(lat: number, lng: number): Promise<string> {
  const fallback = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return fallback;
  }

  try {
    return await geocodingApi.reverse(lat, lng);
  } catch (error) {
    console.warn('Reverse geocoding error, using fallback:', error);
    return fallback;
  }
}

// ===== HELPERS POUR RECENT DEPARTURES =====
interface StoredLocation {
  name: string;
  lat: number;
  lng: number;
  timestamp: number;
}

function getRecentDepartures(): StoredLocation[] {
  try {
    const stored = safeStorage.getItem('recentDepartures');
    return stored ? JSON.parse(stored) : [];
  } catch {
    return [];
  }
}

function addRecentDeparture(location: Location) {
  try {
    let recents = getRecentDepartures();
    recents = recents.filter(r => !(r.lat === location.lat && r.lng === location.lng));
    recents.unshift({ ...location, timestamp: Date.now() });
    recents = recents.slice(0, 5);
    safeStorage.setItem('recentDepartures', JSON.stringify(recents));
  } catch (e) {
    console.warn('Failed to save recent departure:', e);
  }
}

function getCurrentPosition(): Promise<{ lat: number; lng: number }> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Geolocation not supported'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        });
      },
      (error) => {
        reject(error);
      },
      { timeout: 10000, enableHighAccuracy: false }
    );
  });
}

async function fetchRoute(
  departureLat: number,
  departureLng: number,
  arrivalLat: number,
  arrivalLng: number,
): Promise<RouteSummaryResponse | null> {
  if (
    !Number.isFinite(departureLat) ||
    !Number.isFinite(departureLng) ||
    !Number.isFinite(arrivalLat) ||
    !Number.isFinite(arrivalLng)
  ) {
    return null;
  }

  try {
    return await mapboxApi.getRouteSummary(
      departureLat,
      departureLng,
      arrivalLat,
      arrivalLng,
    );
  } catch (error) {
    console.error('Route fetch error:', error);
    return null;
  }
}

function formatDuration(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);

  if (hours === 0) return `${minutes}min`;
  if (minutes === 0) return `${hours}h`;
  return `${hours}h ${minutes}min`;
}

function safeParseInt(value: string, fallback: number): number {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function safeParseFloat(value: string, fallback: number): number {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function roundToHalf(value: number): number {
  return Math.round(value * 2) / 2;
}

function computeSuggestedPrice(distanceKm: number): number | null {
  if (!Number.isFinite(distanceKm) || distanceKm <= 0) {
    return null;
  }

  const BASE_FEE = 2;
  const PER_KM_RATE = 0.18;
  const MIN_PRICE = 3;
  const MAX_PRICE = 60;

  const rawPrice = BASE_FEE + distanceKm * PER_KM_RATE;
  const boundedPrice = Math.min(MAX_PRICE, Math.max(MIN_PRICE, rawPrice));
  return Number(roundToHalf(boundedPrice).toFixed(1));
}

function buildDepartureIso(date: string, time: string): string | null {
  if (!date || !time) return null;
  const dt = new Date(`${date}T${time}:00`);
  if (Number.isNaN(dt.getTime())) return null;
  return dt.toISOString();
}

function extractApiErrorMessage(error: unknown, fallback: string): string {
  const maybeError = error as {
    message?: string;
    details?: { message?: string | string[]; error?: string };
    response?: { data?: { message?: string | string[]; error?: string } };
  };

  const apiMessage =
    maybeError?.details?.message ?? maybeError?.response?.data?.message;
  const apiError =
    maybeError?.details?.error ?? maybeError?.response?.data?.error;

  if (Array.isArray(apiMessage) && apiMessage.length > 0) {
    return apiMessage.join(', ');
  }

  if (typeof apiMessage === 'string' && apiMessage.trim()) {
    return apiMessage;
  }

  if (typeof apiError === 'string' && apiError.trim()) {
    return apiError;
  }

  if (typeof maybeError?.message === 'string' && maybeError.message.trim()) {
    return maybeError.message;
  }

  return fallback;
}

export default function PublishRideModal({
                                           onClose,
                                           editMode = false,
                                           rideData,
                                           tripId,
                                         }: PublishRideModalProps) {
  const [step, setStep] = useState(1);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { isDriverMode } = useApp();
  const { user } = useAuth();
  const canPublishAsDriver = isDriverMode || Boolean(user?.isDriverMode);

  const getCurrentDate = () => {
    const today = new Date();
    return today.toISOString().split('T')[0];
  };

  const getCurrentTime = () => {
    const now = new Date();
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');
    return `${hours}:${minutes}`;
  };

  const initialAvailableSeats = Number.isFinite(Number(rideData?.availableSeats))
    ? Number(rideData.availableSeats)
    : 1;

  const [formData, setFormData] = useState({
    from: rideData?.from || rideData?.departureLabel || '',
    to: rideData?.to || rideData?.destinationLabel || '',
    date: rideData?.date || getCurrentDate(),
    time: rideData?.time || getCurrentTime(),
    availableSeats: initialAvailableSeats,
    price: Number.isFinite(Number(rideData?.price)) ? Number(rideData.price) : 5,
    isRecurring: Boolean(rideData?.isRecurring),
    recurringDays: Array.isArray(rideData?.recurringDays)
      ? rideData.recurringDays
      : [],
    notes: rideData?.notes || '',
  });
  const [isAutoPriceEnabled, setIsAutoPriceEnabled] = useState(!editMode);

  const [departureLocation, setDepartureLocation] = useState<Location | null>(
    rideData?.departureLocation
      ? {
        name:
          rideData.departureLocation.name ||
          rideData.from ||
          rideData.departureLabel ||
          '',
        lat: rideData.departureLocation.lat,
        lng: rideData.departureLocation.lng,
      }
      : Number.isFinite(Number(rideData?.departureLat)) &&
      Number.isFinite(Number(rideData?.departureLng))
        ? {
          name: rideData?.departureLabel || rideData?.from || '',
          lat: Number(rideData.departureLat),
          lng: Number(rideData.departureLng),
        }
        : null,
  );

  const [arrivalLocation, setArrivalLocation] = useState<Location | null>(
    rideData?.arrivalLocation
      ? {
        name:
          rideData.arrivalLocation.name ||
          rideData.to ||
          rideData.destinationLabel ||
          '',
        lat: rideData.arrivalLocation.lat,
        lng: rideData.arrivalLocation.lng,
      }
      : Number.isFinite(Number(rideData?.destinationLat)) &&
      Number.isFinite(Number(rideData?.destinationLng))
        ? {
          name: rideData?.destinationLabel || rideData?.to || '',
          lat: Number(rideData.destinationLat),
          lng: Number(rideData.destinationLng),
        }
        : null,
  );

  const [selectingLocation, setSelectingLocation] = useState<
    'departure' | 'arrival' | null
  >(null);

  const [departureSuggestions, setDepartureSuggestions] = useState<
    GeocodingSuggestion[]
  >([]);
  const [arrivalSuggestions, setArrivalSuggestions] = useState<
    GeocodingSuggestion[]
  >([]);
  const [isLoadingDeparture, setIsLoadingDeparture] = useState(false);
  const [isLoadingArrival, setIsLoadingArrival] = useState(false);
  const [showDepartureSuggestions, setShowDepartureSuggestions] =
    useState(false);
  const [showArrivalSuggestions, setShowArrivalSuggestions] = useState(false);
  const [searchMenuField, setSearchMenuField] = useState<
    'departure' | 'arrival' | null
  >(null);

  const [recentDepartures, setRecentDepartures] = useState<StoredLocation[]>(() =>
    getRecentDepartures()
  );

  const [routeInfo, setRouteInfo] = useState<RouteSummaryResponse | null>(null);
  const [isLoadingRoute, setIsLoadingRoute] = useState(false);

  const departureTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const arrivalTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const departureAbortRef = useRef<AbortController | null>(null);
  const arrivalAbortRef = useRef<AbortController | null>(null);
  const departureBlurTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const arrivalBlurTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  
  // Mapbox refs
  const mapContainer = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const routeLayerRef = useRef<L.Polyline | null>(null);
  const departureMarkerRef = useRef<L.Marker | null>(null);
  const arrivalMarkerRef = useRef<L.Marker | null>(null);
  const routeGeometryRequestIdRef = useRef(0);
  const departureReverseGeocodeRequestIdRef = useRef(0);
  const arrivalReverseGeocodeRequestIdRef = useRef(0);
  const [routeGeoJSON, setRouteGeoJSON] = useState<RouteGeometryResponse | null>(null);
  const [isMapboxTileUnavailable, setIsMapboxTileUnavailable] = useState(false);

  const applyDepartureLocation = useCallback((location: Location) => {
    departureReverseGeocodeRequestIdRef.current += 1;
    const normalized = buildNormalizedLocation(
      location.name,
      location.lat,
      location.lng,
    );
    setDepartureLocation(normalized);
    setFormData((prev) => ({ ...prev, from: normalized.name }));
  }, []);

  const applyArrivalLocation = useCallback((location: Location) => {
    arrivalReverseGeocodeRequestIdRef.current += 1;
    const normalized = buildNormalizedLocation(
      location.name,
      location.lat,
      location.lng,
    );
    setArrivalLocation(normalized);
    setFormData((prev) => ({ ...prev, to: normalized.name }));
  }, []);

  const resolveLatestReverseGeocodedLocation = useCallback(
    async (
      type: 'departure' | 'arrival',
      lat: number,
      lng: number,
    ): Promise<Location | null> => {
      const requestId =
        type === 'departure'
          ? ++departureReverseGeocodeRequestIdRef.current
          : ++arrivalReverseGeocodeRequestIdRef.current;

      const locationName = await reverseGeocode(lat, lng);
      const latestRequestId =
        type === 'departure'
          ? departureReverseGeocodeRequestIdRef.current
          : arrivalReverseGeocodeRequestIdRef.current;

      if (requestId !== latestRequestId) {
        return null;
      }

      return { name: locationName, lat, lng };
    },
    [],
  );

  const destroyLeafletMap = useCallback(() => {
    if (!map.current) return;

    try {
      map.current.off();
      map.current.remove();
    } catch (error) {
      console.warn('Leaflet cleanup failed:', error);
    } finally {
      tileLayerRef.current = null;
      routeLayerRef.current = null;
      departureMarkerRef.current = null;
      arrivalMarkerRef.current = null;
      map.current = null;
    }
  }, []);

  const ensureTileLayerMounted = useCallback(() => {
    if (!map.current) return;

    if (!tileLayerRef.current) {
      tileLayerRef.current = L.tileLayer(MAPBOX_PROXY_TILE_URL, {
        attribution: MAPBOX_TILE_ATTRIBUTION,
        maxZoom: 19,
      });

      tileLayerRef.current.on('tileerror', () => {
        setIsMapboxTileUnavailable(true);
        toast.error('La carte Mapbox est temporairement indisponible.');
      });
    }

    if (!map.current.hasLayer(tileLayerRef.current)) {
      tileLayerRef.current.addTo(map.current);
    }
  }, []);

  const ensureLeafletSize = useCallback(() => {
    if (!map.current) return;

    map.current.invalidateSize();

    requestAnimationFrame(() => {
      map.current?.invalidateSize();
      setTimeout(() => {
        map.current?.invalidateSize();
      }, 140);
    });
  }, []);

  const handleDepartureInput = useCallback((value: string) => {
    const normalizedInput = normalizeLocationLabel(value);
    setFormData((prev) => ({ ...prev, from: value }));
    setDepartureLocation((current) => {
      if (!current) return current;
      return normalizeLocationLabel(current.name) === normalizedInput
        ? current
        : null;
    });

    // Clear any pending blur timeout when user types
    if (departureBlurTimeoutRef.current) {
      clearTimeout(departureBlurTimeoutRef.current);
      departureBlurTimeoutRef.current = null;
    }

    // Always show suggestions area when user types
    setShowDepartureSuggestions(true);
    setSearchMenuField(value.trim() ? null : 'departure');
    setRecentDepartures(getRecentDepartures());

    // Clear previous timeout and abort request
    if (departureTimeoutRef.current) {
      clearTimeout(departureTimeoutRef.current);
    }
    if (departureAbortRef.current) {
      departureAbortRef.current.abort();
    }

    if (!value.trim()) {
      setDepartureSuggestions([]);
      setIsLoadingDeparture(false);
      return;
    }

    setIsLoadingDeparture(true);
    const controller = new AbortController();
    departureAbortRef.current = controller;

    departureTimeoutRef.current = setTimeout(async () => {
      try {
        const suggestions = await fetchGeocodingSuggestions(value);
        // Only update if this request wasn't aborted
        if (!controller.signal.aborted) {
          setDepartureSuggestions(suggestions);
          // Only hide loading if we got results, otherwise keep loading state visible
          setIsLoadingDeparture(false);
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          console.error('Geocoding error:', error);
          setIsLoadingDeparture(false);
        }
      }
    }, 300);
  }, []);

  const handleArrivalInput = useCallback((value: string) => {
    const normalizedInput = normalizeLocationLabel(value);
    setFormData((prev) => ({ ...prev, to: value }));
    setArrivalLocation((current) => {
      if (!current) return current;
      return normalizeLocationLabel(current.name) === normalizedInput
        ? current
        : null;
    });

    // Clear any pending blur timeout when user types
    if (arrivalBlurTimeoutRef.current) {
      clearTimeout(arrivalBlurTimeoutRef.current);
      arrivalBlurTimeoutRef.current = null;
    }

    // Always show suggestions area when user types
    setShowArrivalSuggestions(true);
    setSearchMenuField(value.trim() ? null : 'arrival');

    // Clear previous timeout and abort request
    if (arrivalTimeoutRef.current) {
      clearTimeout(arrivalTimeoutRef.current);
    }
    if (arrivalAbortRef.current) {
      arrivalAbortRef.current.abort();
    }

    if (!value.trim()) {
      setArrivalSuggestions([]);
      setIsLoadingArrival(false);
      return;
    }

    setIsLoadingArrival(true);
    const controller = new AbortController();
    arrivalAbortRef.current = controller;

    arrivalTimeoutRef.current = setTimeout(async () => {
      try {
        const suggestions = await fetchGeocodingSuggestions(value);
        // Only update if this request wasn't aborted
        if (!controller.signal.aborted) {
          setArrivalSuggestions(suggestions);
          // Only hide loading if we got results, otherwise keep loading state visible
          setIsLoadingArrival(false);
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          console.error('Geocoding error:', error);
          setIsLoadingArrival(false);
        }
      }
    }, 300);
  }, []);

  const selectDepartureSuggestion = (suggestion: GeocodingSuggestion) => {
    const newDeparture: Location = {
      name: suggestion.place_name,
      lat: suggestion.center[1],
      lng: suggestion.center[0],
    };
    applyDepartureLocation(newDeparture);
    addRecentDeparture(newDeparture);
    setRecentDepartures(getRecentDepartures());
    setSearchMenuField(null);
    // Immediately hide dropdown and clear suggestions
    setShowDepartureSuggestions(false);
    setDepartureSuggestions([]);
    setIsLoadingDeparture(false);
    // Cancel any pending request
    if (departureAbortRef.current) {
      departureAbortRef.current.abort();
    }
  };

  const selectArrivalSuggestion = (suggestion: GeocodingSuggestion) => {
    const newArrival: Location = {
      name: suggestion.place_name,
      lat: suggestion.center[1],
      lng: suggestion.center[0],
    };
    applyArrivalLocation(newArrival);
    setSearchMenuField(null);
    // Immediately hide dropdown and clear suggestions
    setShowArrivalSuggestions(false);
    setArrivalSuggestions([]);
    setIsLoadingArrival(false);
    // Cancel any pending request
    if (arrivalAbortRef.current) {
      arrivalAbortRef.current.abort();
    }
  };

  const handleCurrentLocation = useCallback(async () => {
    try {
      const { lat, lng } = await getCurrentPosition();
      const newLocation = await resolveLatestReverseGeocodedLocation(
        'departure',
        lat,
        lng,
      );
      if (!newLocation) {
        return;
      }
      applyDepartureLocation(newLocation);
      addRecentDeparture(newLocation);
      setRecentDepartures(getRecentDepartures());
      setShowDepartureSuggestions(false);
      toast.success(`Départ: ${newLocation.name}`);
    } catch (error) {
      console.error('Geolocation error:', error);
      toast.error('Impossible de récupérer votre position');
    }
  }, [applyDepartureLocation, resolveLatestReverseGeocodedLocation]);

  const handleUseCurrentLocation = useCallback(
    async (field: 'departure' | 'arrival') => {
      if (field === 'departure') {
        await handleCurrentLocation();
        setSearchMenuField(null);
        return;
      }

      try {
        const { lat, lng } = await getCurrentPosition();
        const newLocation = await resolveLatestReverseGeocodedLocation(
          'arrival',
          lat,
          lng,
        );
        if (!newLocation) {
          return;
        }

        applyArrivalLocation(newLocation);
        setShowArrivalSuggestions(false);
        setArrivalSuggestions([]);
        setSearchMenuField(null);
        toast.success(`ArrivÃ©e: ${newLocation.name}`);
      } catch (error) {
        console.error('Geolocation error:', error);
        toast.error('Impossible de rÃ©cupÃ©rer votre position');
      }
    },
    [applyArrivalLocation, handleCurrentLocation, resolveLatestReverseGeocodedLocation],
  );

  const openMapPicker = useCallback((field: 'departure' | 'arrival') => {
    setStep(2);
    setSelectingLocation(field);
    setSearchMenuField(null);
    setShowDepartureSuggestions(false);
    setShowArrivalSuggestions(false);
  }, []);

  useEffect(() => {
    if (!departureLocation || !arrivalLocation) {
      setRouteInfo(null);
      return;
    }

    let cancelled = false;

    const loadRoute = async () => {
      setIsLoadingRoute(true);
      const info = await fetchRoute(
        departureLocation.lat,
        departureLocation.lng,
        arrivalLocation.lat,
        arrivalLocation.lng,
      );

      if (!cancelled) {
        setRouteInfo(info);
        setIsLoadingRoute(false);
      }
    };

    void loadRoute();

    return () => {
      cancelled = true;
    };
  }, [departureLocation, arrivalLocation]);

  useEffect(() => {
    if (!isAutoPriceEnabled || !routeInfo) {
      return;
    }

    const suggestedPrice = computeSuggestedPrice(routeInfo.distance);
    if (suggestedPrice === null) {
      return;
    }

    setFormData((prev) => ({ ...prev, price: suggestedPrice }));
  }, [isAutoPriceEnabled, routeInfo]);

   useEffect(() => {
    return () => {
      if (departureTimeoutRef.current) {
        clearTimeout(departureTimeoutRef.current);
      }
      if (arrivalTimeoutRef.current) {
        clearTimeout(arrivalTimeoutRef.current);
      }
      if (departureBlurTimeoutRef.current) {
        clearTimeout(departureBlurTimeoutRef.current);
      }
      if (arrivalBlurTimeoutRef.current) {
        clearTimeout(arrivalBlurTimeoutRef.current);
      }
      // Abort any pending requests on unmount
      if (departureAbortRef.current) {
        departureAbortRef.current.abort();
      }
      if (arrivalAbortRef.current) {
        arrivalAbortRef.current.abort();
      }
    };
  }, []);

  useLayoutEffect(() => {
    return () => {
      destroyLeafletMap();
    };
  }, [destroyLeafletMap]);

  // Initialize Leaflet map with Mapbox tiles (proxied by backend)
  useLayoutEffect(() => {
    if (step !== 2 || !mapContainer.current) {
      setIsMapboxTileUnavailable(false);
      destroyLeafletMap();
      return;
    }

    // Initialize map if not already done
    if (!map.current) {
      try {
        setIsMapboxTileUnavailable(false);
        map.current = L.map(mapContainer.current).setView([45.4, -75.6], 11);
      } catch (error) {
        setIsMapboxTileUnavailable(true);
        toast.error('La carte Mapbox est temporairement indisponible.');
        console.error('Failed to initialize Leaflet:', error);
      }
    }

    ensureTileLayerMounted();
    ensureLeafletSize();

    return () => {
      destroyLeafletMap();
    };
  }, [step, destroyLeafletMap, ensureLeafletSize, ensureTileLayerMounted]);

  useEffect(() => {
    if (step !== 2 || !map.current || !mapContainer.current) return;

    ensureLeafletSize();

    const observer = new ResizeObserver(() => {
      ensureLeafletSize();
    });
    observer.observe(mapContainer.current);

    return () => {
      observer.disconnect();
    };
  }, [step, ensureLeafletSize]);

  useEffect(() => {
    if (step !== 2 || !map.current) return;

    ensureTileLayerMounted();
    ensureLeafletSize();
  }, [
    step,
    selectingLocation,
    departureLocation,
    arrivalLocation,
    ensureLeafletSize,
    ensureTileLayerMounted,
  ]);

  useEffect(() => {
    if (step !== 2 || !map.current || !selectingLocation) {
      return;
    }

    const mapInstance = map.current;

    const onMapClick = (event: L.LeafletMouseEvent) => {
      const lat = Number(event.latlng.lat.toFixed(6));
      const lng = Number(event.latlng.lng.toFixed(6));
      const target = selectingLocation;

      void (async () => {
        const newLocation = await resolveLatestReverseGeocodedLocation(
          target,
          lat,
          lng,
        );
        if (!newLocation) {
          return;
        }

        if (target === 'departure') {
          applyDepartureLocation(newLocation);
          toast.success(`Départ: ${newLocation.name}`);
        } else {
          applyArrivalLocation(newLocation);
          toast.success(`Arrivée: ${newLocation.name}`);
        }

        setSelectingLocation(null);
      })();
    };

    mapInstance.on('click', onMapClick);

    return () => {
      mapInstance.off('click', onMapClick);
    };
  }, [
    step,
    selectingLocation,
    applyArrivalLocation,
    applyDepartureLocation,
    resolveLatestReverseGeocodedLocation,
  ]);

  const fitMapToLocations = () => {
    if (!map.current || !departureLocation || !arrivalLocation) {
      return;
    }

    const bounds = L.latLngBounds([
      [departureLocation.lat, departureLocation.lng],
      [arrivalLocation.lat, arrivalLocation.lng],
    ]);

    map.current.fitBounds(bounds, { padding: [50, 50] });
  };

  const handleMarkerDragEnd = useCallback(
    (target: 'departure' | 'arrival', marker: L.Marker) => {
      const latLng = marker.getLatLng();
      const lat = Number(latLng.lat.toFixed(6));
      const lng = Number(latLng.lng.toFixed(6));

      void (async () => {
        const newLocation = await resolveLatestReverseGeocodedLocation(
          target,
          lat,
          lng,
        );
        if (!newLocation) {
          return;
        }

        if (target === 'departure') {
          applyDepartureLocation(newLocation);
          addRecentDeparture(newLocation);
          setRecentDepartures(getRecentDepartures());
        } else {
          applyArrivalLocation(newLocation);
        }
      })();
    },
    [
      applyArrivalLocation,
      applyDepartureLocation,
      resolveLatestReverseGeocodedLocation,
    ],
  );

  useEffect(() => {
    if (step !== 2 || !map.current) {
      routeGeometryRequestIdRef.current += 1;
      return;
    }

    if (!departureLocation || !arrivalLocation) {
      routeGeometryRequestIdRef.current += 1;
      setRouteGeoJSON(null);
      if (routeLayerRef.current) {
        map.current?.removeLayer(routeLayerRef.current);
        routeLayerRef.current = null;
      }
      updateMarkers();
      return;
    }

    void loadRouteGeometry();
  }, [step, departureLocation, arrivalLocation]);

  const loadRouteGeometry = async () => {
    if (!departureLocation || !arrivalLocation || !map.current) return;

    const requestId = ++routeGeometryRequestIdRef.current;
    const departureSnapshot = {
      lat: departureLocation.lat,
      lng: departureLocation.lng,
    };
    const arrivalSnapshot = {
      lat: arrivalLocation.lat,
      lng: arrivalLocation.lng,
    };

    try {
      const geometry = await mapboxApi.getRouteGeometry(
        departureSnapshot.lat,
        departureSnapshot.lng,
        arrivalSnapshot.lat,
        arrivalSnapshot.lng,
      );

      if (requestId !== routeGeometryRequestIdRef.current) {
        return;
      }

      if (!map.current) return;

      if (geometry && geometry.coordinates.length > 0) {
        setRouteGeoJSON(geometry);
        updateMapWithRoute(geometry);
      } else {
        setRouteGeoJSON(null);
        if (routeLayerRef.current) {
          map.current.removeLayer(routeLayerRef.current);
          routeLayerRef.current = null;
        }
        updateMarkers();
        fitMapToLocations();
      }
    } catch (error) {
      if (requestId !== routeGeometryRequestIdRef.current) {
        return;
      }

      console.error('Failed to load route geometry:', error);
      setRouteGeoJSON(null);
      if (routeLayerRef.current) {
        map.current.removeLayer(routeLayerRef.current);
        routeLayerRef.current = null;
      }
      updateMarkers();
      fitMapToLocations();
    }
  };

  const updateMapWithRoute = (geometry: RouteGeometryResponse) => {
    if (!map.current) return;

    drawRoute(geometry);
  };

  const drawRoute = (geometry: RouteGeometryResponse) => {
    if (!map.current) return;

    const mapInstance = map.current;

    // REMOVE old route safely
    if (routeLayerRef.current) {
      mapInstance.removeLayer(routeLayerRef.current);
      routeLayerRef.current = null;
    }

    if (geometry.coordinates.length > 0) {
      const coordinates = geometry.coordinates.map(([lng, lat]) => [lat, lng]);

      const polyline = L.polyline(coordinates, {
        color: '#16a34a',
        weight: 4,
        opacity: 0.8,
      }).addTo(mapInstance);

      routeLayerRef.current = polyline;
    }

    updateMarkers();
    fitMapToLocations();
  };

  const updateMarkers = () => {
    if (!map.current) return;

    const mapInstance = map.current;

    // departure marker
    if (departureLocation) {
      if (!departureMarkerRef.current) {
        departureMarkerRef.current = L.marker(
          [departureLocation.lat, departureLocation.lng],
          { draggable: true, icon: DEPARTURE_MARKER_ICON }
        ).addTo(mapInstance);

        departureMarkerRef.current.on('dragend', () => {
          if (!departureMarkerRef.current) return;
          handleMarkerDragEnd('departure', departureMarkerRef.current);
        });
      } else {
        departureMarkerRef.current.setLatLng([
          departureLocation.lat,
          departureLocation.lng,
        ]);
        departureMarkerRef.current.setIcon(DEPARTURE_MARKER_ICON);
      }
    } else if (departureMarkerRef.current) {
      mapInstance.removeLayer(departureMarkerRef.current);
      departureMarkerRef.current = null;
    }

    // arrival marker
    if (arrivalLocation) {
      if (!arrivalMarkerRef.current) {
        arrivalMarkerRef.current = L.marker(
          [arrivalLocation.lat, arrivalLocation.lng],
          { draggable: true, icon: ARRIVAL_MARKER_ICON }
        ).addTo(mapInstance);

        arrivalMarkerRef.current.on('dragend', () => {
          if (!arrivalMarkerRef.current) return;
          handleMarkerDragEnd('arrival', arrivalMarkerRef.current);
        });
      } else {
        arrivalMarkerRef.current.setLatLng([
          arrivalLocation.lat,
          arrivalLocation.lng,
        ]);
        arrivalMarkerRef.current.setIcon(ARRIVAL_MARKER_ICON);
      }
    } else if (arrivalMarkerRef.current) {
      mapInstance.removeLayer(arrivalMarkerRef.current);
      arrivalMarkerRef.current = null;
    }
  };

  const handleSubmit = async () => {
    if (!canPublishAsDriver) {
      toast.error('Mode conducteur requis');
      return;
    }

    if (!departureLocation && !normalizeLocationLabel(formData.from)) {
      toast.error('Veuillez sélectionner un point de départ');
      return;
    }

    if (!departureLocation) {
      toast.error('Veuillez sélectionner les coordonnées du point de départ');
      return;
    }

    if (!isLocationStructurallyValid(departureLocation)) {
      toast.error('Coordonnées de départ invalides');
      return;
    }

    if (!isLocationLabelAligned(departureLocation, formData.from)) {
      toast.error(
        'Le libellé du départ ne correspond plus au point sélectionné. Re-sélectionnez une suggestion ou la carte.',
      );
      return;
    }

    if (
      typeof departureLocation.lat !== 'number' ||
      !Number.isFinite(departureLocation.lat)
    ) {
      toast.error('Latitude de départ invalide (valeur non-numérique ou infinie)');
      return;
    }

    if (
      typeof departureLocation.lng !== 'number' ||
      !Number.isFinite(departureLocation.lng)
    ) {
      toast.error(
        'Longitude de départ invalide (valeur non-numérique ou infinie)',
      );
      return;
    }

    if (!isValidLatitude(departureLocation.lat)) {
      toast.error('Latitude de départ hors limites (doit être entre -90 et 90)');
      return;
    }

    if (!isValidLongitude(departureLocation.lng)) {
      toast.error(
        'Longitude de départ hors limites (doit être entre -180 et 180)',
      );
      return;
    }

    if (!arrivalLocation && !normalizeLocationLabel(formData.to)) {
      toast.error("Veuillez sélectionner un point d'arrivée");
      return;
    }

    if (!arrivalLocation) {
      toast.error("Veuillez sélectionner les coordonnées du point d'arrivée");
      return;
    }

    if (!isLocationStructurallyValid(arrivalLocation)) {
      toast.error("Coordonnées d'arrivée invalides");
      return;
    }

    if (!isLocationLabelAligned(arrivalLocation, formData.to)) {
      toast.error(
        "Le libellé d'arrivée ne correspond plus au point sélectionné. Re-sélectionnez une suggestion ou la carte.",
      );
      return;
    }

    if (
      typeof arrivalLocation.lat !== 'number' ||
      !Number.isFinite(arrivalLocation.lat)
    ) {
      toast.error("Latitude d'arrivée invalide (valeur non-numérique ou infinie)");
      return;
    }

    if (
      typeof arrivalLocation.lng !== 'number' ||
      !Number.isFinite(arrivalLocation.lng)
    ) {
      toast.error(
        "Longitude d'arrivée invalide (valeur non-numérique ou infinie)",
      );
      return;
    }

    if (!isValidLatitude(arrivalLocation.lat)) {
      toast.error("Latitude d'arrivée hors limites (doit être entre -90 et 90)");
      return;
    }

    if (!isValidLongitude(arrivalLocation.lng)) {
      toast.error(
        "Longitude d'arrivée hors limites (doit être entre -180 et 180)",
      );
      return;
    }

    if (
      !Number.isInteger(formData.availableSeats) ||
      formData.availableSeats < 1
    ) {
      toast.error('Nombre de places disponibles invalide');
      return;
    }

    if (!Number.isFinite(formData.price) || formData.price < 0) {
      toast.error('Prix invalide');
      return;
    }

    const departureTime = buildDepartureIso(formData.date, formData.time);
    if (!departureTime) {
      toast.error("Date ou heure de départ invalide");
      return;
    }

    setIsSubmitting(true);

    try {
      const effectiveTripId = tripId || rideData?.id;

      if (editMode && effectiveTripId) {
        const updatePayload: UpdateTripPayload = {
          departureLabel: departureLocation.name || formData.from,
          departureLat: departureLocation.lat,
          departureLng: departureLocation.lng,
          destinationLabel: arrivalLocation.name || formData.to,
          destinationLat: arrivalLocation.lat,
          destinationLng: arrivalLocation.lng,
          departureTime,
          availableSeats: Number(formData.availableSeats),
          price: Number(formData.price),
          recurringDays:
            formData.isRecurring && formData.recurringDays.length > 0
              ? formData.recurringDays
              : undefined,
        };

        await tripsApi.update(effectiveTripId, updatePayload);
        toast.success('Trajet modifié avec succès');
      } else {
        const createPayload: TripFormPayload = {
          departureLabel: departureLocation.name || formData.from,
          departureLat: departureLocation.lat,
          departureLng: departureLocation.lng,
          destinationLabel: arrivalLocation.name || formData.to,
          destinationLat: arrivalLocation.lat,
          destinationLng: arrivalLocation.lng,
          departureTime,
          availableSeats: Number(formData.availableSeats),
          price: Number(formData.price),
          recurringDays:
            formData.isRecurring && formData.recurringDays.length > 0
              ? formData.recurringDays
              : undefined,
        };

        await tripsApi.create(createPayload);
        toast.success('Trajet publié avec succès');
      }

      onClose();
    } catch (error) {
      const fallback = editMode
        ? 'Erreur lors de la modification du trajet'
        : 'Erreur lors de la publication du trajet';

      const rawMessage = extractApiErrorMessage(error, fallback);

      // Mappe l'erreur metier de conflit (contrainte backend conservee)
      // vers un message utilisateur clair et accentue.
      const isAlreadyScheduled =
        /trajet.*planifi[eé].*cette date|already scheduled/i.test(rawMessage);
      const errorMessage = isAlreadyScheduled
        ? 'Vous avez déjà un trajet planifié à cette date.'
        : rawMessage;

      console.error('Trip submission error:', error);
      toast.error(errorMessage);
    } finally {
      setIsSubmitting(false);
    }
  };

  const daysOfWeek = [
    { id: 'mon', label: 'Lun' },
    { id: 'tue', label: 'Mar' },
    { id: 'wed', label: 'Mer' },
    { id: 'thu', label: 'Jeu' },
    { id: 'fri', label: 'Ven' },
    { id: 'sat', label: 'Sam' },
    { id: 'sun', label: 'Dim' },
  ];

  const popularLocations: Location[] = [
    { name: 'Orléans', lng: -75.5036, lat: 45.4545 },
    { name: 'Barrhaven', lng: -75.735, lat: 45.2733 },
    { name: 'Kanata', lng: -75.9019, lat: 45.3 },
    { name: 'Gatineau', lng: -75.7135, lat: 45.4765 },
    { name: 'Collège La Cité', lng: -75.6176, lat: 45.4292 },
    { name: 'Downtown Ottawa', lng: -75.6972, lat: 45.4215 },
    { name: 'South Keys', lng: -75.6667, lat: 45.3833 },
    { name: 'Nepean', lng: -75.7275, lat: 45.3333 },
    { name: 'Gloucester', lng: -75.4833, lat: 45.4167 },
  ];

  const selectPopularLocation = (location: Location) => {
    if (selectingLocation === 'departure') {
      applyDepartureLocation(location);
      toast.success(`Départ: ${location.name}`);
      setSelectingLocation(null);
    } else if (selectingLocation === 'arrival') {
      applyArrivalLocation(location);
      toast.success(`Arrivée: ${location.name}`);
      setSelectingLocation(null);
    }
  };

  const getMapPosition = (location: Location) => {
    const minLng = -76.0;
    const maxLng = -75.4;
    const minLat = 45.2;
    const maxLat = 45.5;

    const x = ((location.lng - minLng) / (maxLng - minLng)) * 100;
    const y = ((maxLat - location.lat) / (maxLat - minLat)) * 100;

    return {
      x: Math.max(5, Math.min(95, x)),
      y: Math.max(5, Math.min(95, y)),
    };
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4">
      <div className="max-h-[90vh] w-full max-w-6xl overflow-y-auto rounded-2xl bg-card shadow-xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-card p-4 sm:p-6">
          <div>
            <h2 className="text-foreground">
              {editMode ? 'Modifier le trajet' : 'Publier un trajet'}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {step === 1 ? 'Informations de base' : "Sélection de l'itinéraire"}
            </p>
          </div>
          <Button type="button" onClick={onClose} variant="ghost" size="icon">
            <X className="h-5 w-5" />
          </Button>
        </div>

        <div className="px-4 pt-4 sm:px-6">
          <div className="mb-6 flex gap-2">
            <div
              className={`h-2 flex-1 rounded-full ${
                step >= 1 ? 'bg-green-600' : 'bg-muted'
              }`}
            />
            <div
              className={`h-2 flex-1 rounded-full ${
                step >= 2 ? 'bg-green-600' : 'bg-muted'
              }`}
            />
          </div>
        </div>

        <div className="p-4 sm:p-6">
          {step === 1 ? (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <Label htmlFor="from" className="text-foreground">
                    Départ
                  </Label>
                  <div className="relative mt-2">
                    <MapPin className="absolute left-3 top-1/2 z-10 h-5 w-5 -translate-y-1/2 transform text-green-600" />
                    <Input
                      id="from"
                      value={formData.from}
                      onChange={(e) => handleDepartureInput(e.target.value)}
                      onFocus={() => {
                        // Clear any pending blur timeout
                        if (departureBlurTimeoutRef.current) {
                          clearTimeout(departureBlurTimeoutRef.current);
                          departureBlurTimeoutRef.current = null;
                        }
                        setShowDepartureSuggestions(true);
                        setSearchMenuField(
                          formData.from.trim().length === 0 ? 'departure' : null,
                        );
                      }}
                      onBlur={() => {
                        // Delay hiding to allow click on suggestion to register
                        departureBlurTimeoutRef.current = setTimeout(() => {
                          setShowDepartureSuggestions(false);
                          departureBlurTimeoutRef.current = null;
                        }, 150);
                      }}
                      placeholder="Ex: Orléans, Gatineau..."
                      className="pl-10"
                      autoComplete="off"
                    />
                    {showDepartureSuggestions && (
                      <div 
                        className="absolute left-0 right-0 top-full z-20 mt-1 rounded-lg border border-border bg-card shadow-lg"
                        onMouseDown={(e) => {
                          e.preventDefault();
                        }}
                      >
                        {/* Current Location Button */}
                        <button
                          type="button"
                          onClick={() => void handleUseCurrentLocation('departure')}
                          className="w-full border-b border-border px-4 py-3 text-left text-sm transition-colors hover:bg-muted"
                        >
                          <div className="flex items-center gap-2">
                            <Locate className="h-4 w-4 text-emerald-600" />
                            <span className="font-medium text-foreground">📍 Ma position actuelle</span>
                          </div>
                        </button>
                        {searchMenuField === 'departure' && !formData.from.trim() && (
                          <>
                            <button
                              type="button"
                              onClick={() => openMapPicker('departure')}
                              className="flex w-full items-center gap-2 border-b border-border px-4 py-2 text-left text-sm transition-colors hover:bg-muted"
                            >
                              <Map className="h-4 w-4 text-emerald-600" />
                              Rechercher sur la carte
                            </button>
                            <button
                              type="button"
                              onClick={() => setSearchMenuField(null)}
                              className="flex w-full items-center gap-2 border-b border-border px-4 py-2 text-left text-sm transition-colors hover:bg-muted"
                            >
                              <PencilLine className="h-4 w-4 text-emerald-600" />
                              Ã‰crire
                            </button>
                          </>
                        )}

                        {/* Recent Departures */}
                        {!formData.from.trim() && recentDepartures.length > 0 &&
                          recentDepartures.map((recent) => (
                            <button
                              key={`${recent.lat}-${recent.lng}`}
                              type="button"
                              onClick={() => {
                                const location: Location = {
                                  name: recent.name,
                                  lat: recent.lat,
                                  lng: recent.lng,
                                };
                                applyDepartureLocation(location);
                                setShowDepartureSuggestions(false);
                                setDepartureSuggestions([]);
                                setIsLoadingDeparture(false);
                                if (departureAbortRef.current) {
                                  departureAbortRef.current.abort();
                                }
                              }}
                              className="w-full border-b border-border px-4 py-2 text-left text-xs transition-colors last:border-b-0 hover:bg-muted"
                            >
                              <div className="font-medium text-muted-foreground">{recent.name}</div>
                            </button>
                          ))}

                        {/* Search Results */}
                        {formData.from.trim() && departureSuggestions.length > 0 && (
                          <>
                            {showDepartureSuggestions && (
                              <div className="border-b border-border px-4 py-2">
                                <p className="text-xs font-semibold text-muted-foreground">Résultats</p>
                              </div>
                            )}
                            {departureSuggestions.map((suggestion) => (
                              <button
                                key={suggestion.id}
                                type="button"
                                onClick={() => {
                                  selectDepartureSuggestion(suggestion);
                                }}
                                className="w-full border-b border-border px-4 py-2 text-left text-sm transition-colors last:border-b-0 hover:bg-muted"
                              >
                                <div className="font-medium text-foreground">
                                  {suggestion.place_name}
                                </div>
                              </button>
                            ))}
                          </>
                        )}
                      </div>
                    )}
                    {showDepartureSuggestions && isLoadingDeparture && (
                      <div className="absolute left-0 right-0 top-full z-20 mt-1 flex items-center gap-2 rounded-lg border border-border bg-card p-3 text-sm text-muted-foreground shadow-lg">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Recherche en cours...
                      </div>
                    )}
                  </div>
                </div>

                <div>
                  <Label htmlFor="to" className="text-foreground">
                    Arrivée
                  </Label>
                  <div className="relative mt-2">
                    <MapPin className="absolute left-3 top-1/2 z-10 h-5 w-5 -translate-y-1/2 transform text-red-600" />
                    <Input
                      id="to"
                      value={formData.to}
                      onChange={(e) => handleArrivalInput(e.target.value)}
                      onFocus={() => {
                        // Clear any pending blur timeout
                        if (arrivalBlurTimeoutRef.current) {
                          clearTimeout(arrivalBlurTimeoutRef.current);
                          arrivalBlurTimeoutRef.current = null;
                        }
                        setShowArrivalSuggestions(true);
                        setSearchMenuField(
                          formData.to.trim().length === 0 ? 'arrival' : null,
                        );
                      }}
                      onBlur={() => {
                        // Delay hiding to allow click on suggestion to register
                        arrivalBlurTimeoutRef.current = setTimeout(() => {
                          setShowArrivalSuggestions(false);
                          arrivalBlurTimeoutRef.current = null;
                        }, 150);
                      }}
                      placeholder="Collège La Cité"
                      className="pl-10"
                      autoComplete="off"
                    />
                    {showArrivalSuggestions && (
                      <div 
                        className="absolute left-0 right-0 top-full z-20 mt-1 rounded-lg border border-border bg-card shadow-lg"
                        onMouseDown={(e) => {
                          // Prevent blur event from firing when clicking suggestions
                          e.preventDefault();
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => void handleUseCurrentLocation('arrival')}
                          className="w-full border-b border-border px-4 py-3 text-left text-sm transition-colors hover:bg-muted"
                        >
                          <div className="flex items-center gap-2">
                            <Locate className="h-4 w-4 text-emerald-600" />
                            <span className="font-medium text-foreground">Ma position actuelle</span>
                          </div>
                        </button>
                        {searchMenuField === 'arrival' && !formData.to.trim() && (
                          <>
                            <button
                              type="button"
                              onClick={() => openMapPicker('arrival')}
                              className="flex w-full items-center gap-2 border-b border-border px-4 py-2 text-left text-sm transition-colors hover:bg-muted"
                            >
                              <Map className="h-4 w-4 text-emerald-600" />
                              Rechercher sur la carte
                            </button>
                            <button
                              type="button"
                              onClick={() => setSearchMenuField(null)}
                              className="flex w-full items-center gap-2 border-b border-border px-4 py-2 text-left text-sm transition-colors hover:bg-muted"
                            >
                              <PencilLine className="h-4 w-4 text-emerald-600" />
                              Ecrire
                            </button>
                          </>
                        )}
                        {formData.to.trim() && arrivalSuggestions.length > 0 && (
                          <>
                            <div className="border-b border-border px-4 py-2">
                              <p className="text-xs font-semibold text-muted-foreground">Résultats</p>
                            </div>
                            {arrivalSuggestions.map((suggestion) => (
                              <button
                                key={suggestion.id}
                                type="button"
                                onClick={() => selectArrivalSuggestion(suggestion)}
                                className="w-full border-b border-border px-4 py-2 text-left text-sm transition-colors last:border-b-0 hover:bg-muted"
                              >
                                <div className="font-medium text-foreground">
                                  {suggestion.place_name}
                                </div>
                              </button>
                            ))}
                          </>
                        )}
                      </div>
                    )}
                    {showArrivalSuggestions && isLoadingArrival && (
                      <div className="absolute left-0 right-0 top-full z-20 mt-1 flex items-center gap-2 rounded-lg border border-border bg-card p-3 text-sm text-muted-foreground shadow-lg">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Recherche en cours...
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <Label htmlFor="date" className="text-foreground">
                    Date
                  </Label>
                  <div className="relative mt-2">
                    <Calendar className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 transform text-muted-foreground" />
                    <Input
                      id="date"
                      type="date"
                      value={formData.date}
                      onChange={(e) =>
                        setFormData((prev) => ({
                          ...prev,
                          date: e.target.value,
                        }))
                      }
                      className="pl-10"
                    />
                  </div>
                </div>

                <div>
                  <Label htmlFor="time" className="text-foreground">
                    Heure de départ
                  </Label>
                  <div className="relative mt-2">
                    <Clock className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 transform text-muted-foreground" />
                    <Input
                      id="time"
                      type="time"
                      value={formData.time}
                      onChange={(e) =>
                        setFormData((prev) => ({
                          ...prev,
                          time: e.target.value,
                        }))
                      }
                      className="pl-10"
                    />
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-border bg-muted/50 p-4">
                <div className="mb-4 flex items-center gap-3">
                  <Checkbox
                    id="recurring"
                    checked={formData.isRecurring}
                    onCheckedChange={(checked) =>
                      setFormData((prev) => ({
                        ...prev,
                        isRecurring: Boolean(checked),
                      }))
                    }
                  />
                  <div className="flex items-center gap-2">
                    <Repeat className="h-5 w-5 text-green-600" />
                    <Label
                      htmlFor="recurring"
                      className="cursor-pointer text-foreground"
                    >
                      Trajet récurrent
                    </Label>
                  </div>
                </div>

                {formData.isRecurring && (
                  <div>
                    <p className="mb-3 text-sm text-muted-foreground">
                      Sélectionnez les jours de répétition :
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {daysOfWeek.map((day) => (
                        <button
                          key={day.id}
                          type="button"
                          onClick={() => {
                            const days = formData.recurringDays.includes(day.id)
                              ? formData.recurringDays.filter(
                                (d: string) => d !== day.id,
                              )
                              : [...formData.recurringDays, day.id];

                            setFormData((prev) => ({
                              ...prev,
                              recurringDays: days,
                            }));
                          }}
                          className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
                            formData.recurringDays.includes(day.id)
                              ? 'bg-green-600 text-white'
                              : 'border border-border bg-card text-foreground hover:bg-muted'
                          }`}
                        >
                          {day.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <Label htmlFor="availableSeats" className="text-foreground">
                    Places disponibles
                  </Label>
                  <div className="relative mt-2">
                    <Users className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 transform text-muted-foreground" />
                    <Input
                      id="availableSeats"
                      type="number"
                      min="1"
                      max="16"
                      value={formData.availableSeats}
                      onChange={(e) =>
                        setFormData((prev) => ({
                          ...prev,
                          availableSeats: safeParseInt(e.target.value, 1),
                        }))
                      }
                      className="pl-10"
                    />
                  </div>
                </div>

                <div>
                  <Label htmlFor="price" className="text-foreground">
                    Prix par personne ($)
                  </Label>
                  <div className="relative mt-2">
                    <DollarSign className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 transform text-muted-foreground" />
                    <Input
                      id="price"
                      type="number"
                      min="0"
                      step="0.5"
                      value={formData.price}
                      onChange={(e) =>
                        {
                          setIsAutoPriceEnabled(false);
                          setFormData((prev) => ({
                            ...prev,
                            price: safeParseFloat(e.target.value, 0),
                          }));
                        }
                      }
                      className="pl-10"
                    />
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <Checkbox
                      id="autoPrice"
                      checked={isAutoPriceEnabled}
                      onCheckedChange={(checked) =>
                        setIsAutoPriceEnabled(checked === true)
                      }
                    />
                    <Label
                      htmlFor="autoPrice"
                      className="cursor-pointer text-xs text-muted-foreground"
                    >
                      Calcul automatique selon la distance
                    </Label>
                  </div>
                  {isAutoPriceEnabled && routeInfo && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Prix suggere: {computeSuggestedPrice(routeInfo.distance)} $
                    </p>
                  )}
                </div>
              </div>

              <div>
                <Label htmlFor="notes" className="text-foreground">
                  Notes additionnelles (optionnel)
                </Label>
                <Textarea
                  id="notes"
                  value={formData.notes}
                  onChange={(e) =>
                    setFormData((prev) => ({
                      ...prev,
                      notes: e.target.value,
                    }))
                  }
                  placeholder="Ex: Accepte les bagages, arrêt possible à..."
                  className="mt-2 resize-none"
                  rows={3}
                />
              </div>

              <div className="flex gap-3 pt-4">
                <Button
                  type="button"
                  variant="outline"
                  onClick={onClose}
                  className="flex-1"
                  disabled={isSubmitting}
                >
                  Annuler
                </Button>
                <Button
                  type="button"
                  onClick={() => setStep(2)}
                  className="flex-1 bg-green-600 hover:bg-green-700"
                  disabled={isSubmitting}
                >
                  Suivant : Itinéraire
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-lg border border-blue-200 bg-blue-50 p-4 dark:border-blue-800 dark:bg-blue-950/30">
                <p className="text-sm text-blue-900 dark:text-blue-100">
                  <strong>Sélectionnez vos points :</strong> Cliquez sur les
                  boutons ci-dessous puis sur la carte pour placer les
                  marqueurs. Ou utilisez l'autocomplete à l'étape précédente.
                </p>
              </div>

              <div className="flex gap-3">
                <Button
                  type="button"
                  onClick={() =>
                    setSelectingLocation(
                      selectingLocation === 'departure' ? null : 'departure',
                    )
                  }
                  variant={
                    selectingLocation === 'departure' ? 'default' : 'outline'
                  }
                  className={`flex-1 ${
                    selectingLocation === 'departure'
                      ? 'bg-green-600 hover:bg-green-700'
                      : ''
                  } ${departureLocation ? 'border-green-600' : ''}`}
                >
                  <MapPin className="mr-2 h-4 w-4" />
                  Point de départ {departureLocation && '✓'}
                </Button>
                <Button
                  type="button"
                  onClick={() =>
                    setSelectingLocation(
                      selectingLocation === 'arrival' ? null : 'arrival',
                    )
                  }
                  variant={selectingLocation === 'arrival' ? 'default' : 'outline'}
                  className={`flex-1 ${
                    selectingLocation === 'arrival'
                      ? 'bg-red-600 hover:bg-red-700'
                      : ''
                  } ${arrivalLocation ? 'border-red-600' : ''}`}
                >
                  <MapPin className="mr-2 h-4 w-4" />
                  Point d'arrivée {arrivalLocation && '✓'}
                </Button>
              </div>

              {selectingLocation && (
                <div className="rounded-lg border border-border bg-muted/50 p-4">
                  <div className="mb-3 flex items-center gap-2">
                    <Locate className="h-4 w-4 text-muted-foreground" />
                    <p className="text-sm font-medium text-foreground">
                      Lieux populaires à Ottawa :
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {popularLocations.map((location) => (
                      <button
                        key={location.name}
                        type="button"
                        onClick={() => selectPopularLocation(location)}
                        className={`rounded-lg border px-3 py-2 text-left text-sm transition-all hover:scale-105 ${
                          (selectingLocation === 'departure' &&
                            departureLocation?.name === location.name) ||
                          (selectingLocation === 'arrival' &&
                            arrivalLocation?.name === location.name)
                            ? 'bg-green-600 text-white shadow-md'
                            : 'border-border bg-card text-foreground hover:bg-accent'
                        }`}
                      >
                        <div className="flex items-center gap-1">
                          <MapPin className="h-3 w-3" />
                          <span className="truncate">{location.name}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div
                ref={mapContainer}
                className={`relative h-[450px] overflow-hidden rounded-xl border-2 border-border shadow-lg ${
                  selectingLocation ? 'cursor-crosshair' : 'cursor-default'
                }`}
              >
                {selectingLocation && (
                  <div className="absolute left-4 top-4 z-10 rounded-lg bg-black/70 px-3 py-2 text-xs font-medium text-white">
                    Cliquez sur la carte pour placer le{' '}
                    {selectingLocation === 'departure'
                      ? 'départ'
                      : "point d'arrivée"}
                  </div>
                )}
                {isMapboxTileUnavailable && (
                  <div className="absolute bottom-4 left-4 z-10 rounded-lg bg-red-600/90 px-3 py-2 text-xs font-medium text-white shadow-md">
                    La carte Mapbox est temporairement indisponible.
                  </div>
                )}
              </div>

              {departureLocation && arrivalLocation && (
                <div className="space-y-3 rounded-lg border border-border bg-muted/50 p-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <p className="mb-1 text-xs text-muted-foreground">
                        Distance
                      </p>
                      {isLoadingRoute ? (
                        <div className="flex items-center gap-2">
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span className="text-sm text-foreground">
                            Calcul...
                          </span>
                        </div>
                      ) : routeInfo ? (
                        <p className="text-lg font-semibold text-green-600">
                          {routeInfo.distance} km
                        </p>
                      ) : (
                        <p className="text-sm italic text-muted-foreground">
                          Non disponible
                        </p>
                      )}
                    </div>
                    <div>
                      <p className="mb-1 text-xs text-muted-foreground">
                        Durée estimée
                      </p>
                      {isLoadingRoute ? (
                        <div className="flex items-center gap-2">
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span className="text-sm text-foreground">
                            Calcul...
                          </span>
                        </div>
                      ) : routeInfo ? (
                        <p className="text-lg font-semibold text-blue-600">
                          {formatDuration(routeInfo.duration)}
                        </p>
                      ) : (
                        <p className="text-sm italic text-muted-foreground">
                          Non disponible
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )}

              <div className="space-y-3 rounded-lg border border-border bg-muted/50 p-4">
                <div className="flex items-center gap-2">
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-green-600">
                    <MapPin className="h-4 w-4 text-white" />
                  </div>
                  <div className="flex-1">
                    <p className="text-xs text-muted-foreground">Départ</p>
                    <p className="text-sm font-medium text-foreground">
                      {departureLocation?.name || formData.from || 'Non défini'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-red-600">
                    <MapPin className="h-4 w-4 text-white" />
                  </div>
                  <div className="flex-1">
                    <p className="text-xs text-muted-foreground">Arrivée</p>
                    <p className="text-sm font-medium text-foreground">
                      {arrivalLocation?.name || formData.to || 'Non définie'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex gap-3 pt-4">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setStep(1)}
                  className="flex-1"
                  disabled={isSubmitting}
                >
                  Retour
                </Button>
                <Button
                  type="button"
                  onClick={handleSubmit}
                  className="flex-1 bg-green-600 hover:bg-green-700"
                  disabled={isSubmitting}
                >
                  {isSubmitting
                    ? editMode
                      ? 'Enregistrement...'
                      : 'Publication...'
                    : editMode
                      ? 'Enregistrer'
                      : 'Publier le trajet'}
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

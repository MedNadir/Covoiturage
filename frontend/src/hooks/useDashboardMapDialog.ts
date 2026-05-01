import { useCallback, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { toast } from 'sonner';
import { geocodingApi } from '../lib/api/geocoding.api';
import { API_BASE_URL } from '../lib/config';
import { getDashboardSearchMarkerIcon } from '../lib/map/markers';
import type { SearchFieldTarget } from './useDashboardSearch';

type FieldCoords = { lat: number; lng: number };
type FieldSetter = (
  field: SearchFieldTarget,
  value: string,
  coords?: FieldCoords | null,
) => void;

const DEFAULT_CENTER: [number, number] = [45.4215, -75.6972];
const DEFAULT_ZOOM = 11;
const MAPBOX_PROXY_TILE_URL = `${API_BASE_URL}/geocoding/tiles/{z}/{x}/{y}`;
const MAPBOX_TILE_ATTRIBUTION =
  '&copy; <a href="https://www.mapbox.com/about/maps/">Mapbox</a> &copy; OpenStreetMap';

export function useDashboardMapDialog(setFieldValue: FieldSetter) {
  const [mapDialogField, setMapDialogField] = useState<SearchFieldTarget | null>(null);
  const [mapPoint, setMapPoint] = useState<{ lat: number; lng: number } | null>(null);
  const [isApplyingMapPoint, setIsApplyingMapPoint] = useState(false);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const mapboxTileFailureNotifiedRef = useRef(false);

  useEffect(() => {
    if (!mapDialogField) return;

    let rafId: number | null = null;
    let mapInstance: L.Map | null = null;
    let onMapClick: ((event: L.LeafletMouseEvent) => void) | null = null;

    const initMap = () => {
      if (!mapContainerRef.current) {
        rafId = window.requestAnimationFrame(initMap);
        return;
      }
      if (!mapRef.current) {
        mapboxTileFailureNotifiedRef.current = false;
        mapRef.current = L.map(mapContainerRef.current, { doubleClickZoom: false })
          .setView(DEFAULT_CENTER, DEFAULT_ZOOM);
        const mapboxLayer = L.tileLayer(MAPBOX_PROXY_TILE_URL, {
          attribution: MAPBOX_TILE_ATTRIBUTION,
          maxZoom: 19,
        });
        mapboxLayer.once('tileerror', () => {
          if (mapboxTileFailureNotifiedRef.current) return;
          mapboxTileFailureNotifiedRef.current = true;
          toast.error('La carte Mapbox est temporairement indisponible.');
        });
        mapboxLayer.addTo(mapRef.current);
      }
      mapRef.current.invalidateSize();
      window.requestAnimationFrame(() => {
        mapRef.current?.invalidateSize();
      });
      mapInstance = mapRef.current;
      onMapClick = (event: L.LeafletMouseEvent) => {
        const lat = Number(event.latlng.lat.toFixed(6));
        const lng = Number(event.latlng.lng.toFixed(6));
        setMapPoint({ lat, lng });
        const icon = getDashboardSearchMarkerIcon(mapDialogField);
        if (!markerRef.current) {
          markerRef.current = L.marker([lat, lng], { icon }).addTo(mapInstance!);
        } else {
          markerRef.current.setLatLng([lat, lng]);
          markerRef.current.setIcon(icon);
        }
      };
      mapInstance.on('dblclick', onMapClick);
    };
    initMap();

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (mapInstance && onMapClick) mapInstance.off('dblclick', onMapClick);
    };
  }, [mapDialogField]);

  useEffect(() => {
    if (mapDialogField) return;
    markerRef.current?.remove();
    markerRef.current = null;
    if (mapRef.current) {
      mapRef.current.remove();
      mapRef.current = null;
    }
    setMapPoint(null);
    setIsApplyingMapPoint(false);
  }, [mapDialogField]);

  const applyMapSelection = useCallback(async () => {
    if (!mapDialogField || !mapPoint || isApplyingMapPoint) return;
    setIsApplyingMapPoint(true);
    try {
      const label = await geocodingApi.reverse(mapPoint.lat, mapPoint.lng);
      setFieldValue(mapDialogField, label, {
        lat: mapPoint.lat,
        lng: mapPoint.lng,
      });
      setMapDialogField(null);
      toast.success(
        mapDialogField === 'from'
          ? 'Départ sélectionné depuis la carte'
          : 'Arrivée sélectionnée depuis la carte',
      );
    } catch (error) {
      console.error(error);
      toast.error('Impossible de récupérer cette adresse depuis la carte');
    } finally {
      setIsApplyingMapPoint(false);
    }
  }, [isApplyingMapPoint, mapDialogField, mapPoint, setFieldValue]);

  return {
    mapDialogField,
    setMapDialogField,
    mapPoint,
    isApplyingMapPoint,
    mapContainerRef,
    applyMapSelection,
  };
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { MapPin } from 'lucide-react';
import { Button } from './ui/button';
import type { AddressPoint, AddressTarget } from './publish-ride/address.model';
import type { Map, Marker, MapMouseEvent } from 'mapbox-gl';

interface MapboxPointPickerProps {
  token: string;
  activeTarget: AddressTarget;
  value: AddressPoint | null;
  onChange: (point: AddressPoint | null) => void;
  onConfirm?: (point: AddressPoint | null) => void;
  onReset?: () => void;
  resolveLabel: (latitude: number, longitude: number) => Promise<string>;
}

export function MapboxPointPicker({
  token,
  activeTarget,
  value,
  onChange,
  onConfirm,
  onReset,
  resolveLabel,
}: MapboxPointPickerProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<Map | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const requestIdRef = useRef(0);
  const activeTargetRef = useRef<AddressTarget>(activeTarget);
  const valueRef = useRef<AddressPoint | null>(value);
  const onChangeRef = useRef(onChange);
  const onConfirmRef = useRef(onConfirm);
  const resolveLabelRef = useRef(resolveLabel);

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const formattedCoordinates = useMemo(() => {
    if (!value) return 'Aucune position selectionnee';
    return `${value.latitude.toFixed(6)}, ${value.longitude.toFixed(6)}`;
  }, [value]);

  useEffect(() => {
    activeTargetRef.current = activeTarget;
  }, [activeTarget]);

  useEffect(() => {
    valueRef.current = value;
  }, [value]);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    onConfirmRef.current = onConfirm;
  }, [onConfirm]);

  useEffect(() => {
    resolveLabelRef.current = resolveLabel;
  }, [resolveLabel]);

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    if (!token) {
      setError('Token Mapbox manquant.');
      setIsLoading(false);
      return;
    }

    let mounted = true;

    (async () => {
      try {
        const mapboxgl = (await import('mapbox-gl')).default;
        if (!mounted || !mapContainerRef.current) return;

        mapboxgl.accessToken = token;

        const map = new mapboxgl.Map({
          container: mapContainerRef.current,
          style: 'mapbox://styles/mapbox/streets-v12',
          center: [-75.6972, 45.4215],
          zoom: 10,
        });

        mapRef.current = map;
        setIsLoading(false);
        setError(null);

        const applyPoint = async (
          latitude: number,
          longitude: number,
          resolve: boolean,
        ) => {
          const currentReq = ++requestIdRef.current;
          let label =
            valueRef.current?.label || `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;

          if (resolve) {
            try {
              const resolved = await resolveLabelRef.current(latitude, longitude);
              if (typeof resolved === 'string' && resolved.trim()) {
                label = resolved;
              }
            } catch {
              // Fallback coordonnees si reverse geocoding indisponible.
            }
          }

          if (currentReq !== requestIdRef.current) return;
          onChangeRef.current({ label, latitude, longitude });
        };

        const upsertMarker = (longitude: number, latitude: number) => {
          if (!markerRef.current) {
            markerRef.current = new mapboxgl.Marker({
              color: activeTargetRef.current === 'departure' ? '#16a34a' : '#dc2626',
              draggable: true,
            })
              .setLngLat([longitude, latitude])
              .addTo(map);

            markerRef.current.on('drag', () => {
              const lngLat = markerRef.current.getLngLat();
              void applyPoint(Number(lngLat.lat), Number(lngLat.lng), false);
            });

            markerRef.current.on('dragend', () => {
              const lngLat = markerRef.current.getLngLat();
              void applyPoint(Number(lngLat.lat), Number(lngLat.lng), true);
            });
            return;
          }

          markerRef.current.setLngLat([longitude, latitude]);
        };

        map.on('click', (event: MapMouseEvent) => {
          const latitude = Number(event.lngLat.lat.toFixed(6));
          const longitude = Number(event.lngLat.lng.toFixed(6));
          upsertMarker(longitude, latitude);
          void applyPoint(latitude, longitude, true);
        });
      } catch {
        if (mounted) {
          setError('Impossible de charger la carte Mapbox.');
          setIsLoading(false);
        }
      }
    })();

    return () => {
      mounted = false;
      markerRef.current?.remove();
      markerRef.current = null;
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, [token]);

  useEffect(() => {
    if (!markerRef.current) return;
    markerRef.current.remove();
    markerRef.current = null;
  }, [activeTarget]);

  useEffect(() => {
    if (!mapRef.current) return;

    if (!value) {
      markerRef.current?.remove();
      markerRef.current = null;
      return;
    }

    const lngLat: [number, number] = [value.longitude, value.latitude];

    const map = mapRef.current;

    if (!markerRef.current) {
      (async () => {
        const mapboxgl = (await import('mapbox-gl')).default;
        if (!mapRef.current) return;
        markerRef.current = new mapboxgl.Marker({
          color: activeTargetRef.current === 'departure' ? '#16a34a' : '#dc2626',
          draggable: true,
        })
          .setLngLat(lngLat)
          .addTo(mapRef.current);

        markerRef.current.on('drag', () => {
          const markerLngLat = markerRef.current.getLngLat();
          onChangeRef.current({
            label:
              valueRef.current?.label ||
              `${Number(markerLngLat.lat).toFixed(5)}, ${Number(markerLngLat.lng).toFixed(5)}`,
            latitude: Number(markerLngLat.lat),
            longitude: Number(markerLngLat.lng),
          });
        });

        markerRef.current.on('dragend', async () => {
          const markerLngLat = markerRef.current.getLngLat();
          const latitude = Number(markerLngLat.lat);
          const longitude = Number(markerLngLat.lng);
          let label = `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
          try {
            const resolved = await resolveLabelRef.current(latitude, longitude);
            if (typeof resolved === 'string' && resolved.trim()) {
              label = resolved;
            }
          } catch {
            // fallback coordonnees
          }
          onChangeRef.current({ label, latitude, longitude });
        });
      })();
      return;
    }

    markerRef.current.setLngLat(lngLat);

    map.flyTo({ center: lngLat, zoom: 12, duration: 350 });
  }, [value]);

  return (
    <div className="space-y-3">
      <div className="relative overflow-hidden rounded-xl border border-border">
        <div ref={mapContainerRef} className="h-[340px] w-full" />

        {(isLoading || error) && (
          <div className="absolute inset-0 flex items-center justify-center bg-background/90 p-4">
            <p className="text-sm text-muted-foreground">
              {error || 'Chargement de la carte...'}
            </p>
          </div>
        )}
      </div>

      <div className="rounded-xl border border-border bg-muted/20 p-3">
        <p className="text-xs text-muted-foreground">Point actif</p>
        <p className="font-medium text-foreground">
          {activeTarget === 'departure' ? 'Depart' : 'Arrivee'}
        </p>

        <div className="mt-2 flex items-center gap-2 text-sm">
          <MapPin className="h-4 w-4 text-muted-foreground" />
          <span>{formattedCoordinates}</span>
        </div>

        {value && (
          <p className="mt-1 text-xs text-muted-foreground truncate">{value.label}</p>
        )}

        <div className="mt-3 flex gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              onReset?.();
              onChange(null);
            }}
          >
            Reinitialiser
          </Button>
          <Button
            type="button"
            onClick={() => onConfirmRef.current?.(value)}
            disabled={!value}
            className="bg-green-600 hover:bg-green-700"
          >
            Confirmer le point
          </Button>
        </div>
      </div>
    </div>
  );
}


import { useCallback, useState } from 'react';
import { toast } from 'sonner';
import { geocodingApi } from '../lib/api/geocoding.api';
import type { SearchFieldTarget } from './useDashboardSearch';

type FieldSetter = (
  field: SearchFieldTarget,
  value: string,
  coords?: { lat: number; lng: number } | null,
) => void;

export function useDashboardGeolocation(setFieldValue: FieldSetter) {
  const [isLocating, setIsLocating] = useState(false);

  const useCurrentLocation = useCallback(
    async (field: SearchFieldTarget) => {
      if (isLocating) return;
      if (!('geolocation' in navigator)) {
        toast.error('La géolocalisation n’est pas disponible sur cet appareil');
        return;
      }
      setIsLocating(true);
      navigator.geolocation.getCurrentPosition(
        async (position) => {
          try {
            const lat = Number(position.coords.latitude.toFixed(6));
            const lng = Number(position.coords.longitude.toFixed(6));
            const label = await geocodingApi.reverse(lat, lng);
            setFieldValue(field, label, { lat, lng });
            toast.success(
              field === 'from'
                ? 'Départ mis à jour avec votre position'
                : 'Arrivée mise à jour avec votre position',
            );
          } catch (error) {
            console.error(error);
            toast.error('Impossible de convertir votre position en adresse');
          } finally {
            setIsLocating(false);
          }
        },
        (error) => {
          console.error(error);
          setIsLocating(false);
          toast.error(
            'Autorisez la localisation dans le navigateur pour utiliser cette option',
          );
        },
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
      );
    },
    [isLocating, setFieldValue],
  );

  return { isLocating, useCurrentLocation };
}

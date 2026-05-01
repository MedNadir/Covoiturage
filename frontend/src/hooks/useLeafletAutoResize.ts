import { useEffect } from 'react';
import type { Map as LeafletMap } from 'leaflet';

interface UseLeafletAutoResizeParams {
  map: LeafletMap | null;
  deps: readonly unknown[];
  delay?: number;
}

export function useLeafletAutoResize({
  map,
  deps,
  delay = 100,
}: UseLeafletAutoResizeParams): void {
  useEffect(() => {
    if (!map) {
      return;
    }

    const timer = setTimeout(() => {
      map.invalidateSize();
    }, delay);

    return () => {
      clearTimeout(timer);
    };
  }, [map, delay, ...deps]);
}


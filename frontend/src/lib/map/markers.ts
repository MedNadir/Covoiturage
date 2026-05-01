import L from 'leaflet';

type MarkerType = 'departure' | 'arrival';

const MARKER_COLORS: Record<MarkerType, string> = {
  departure: '#16a34a',
  arrival: '#dc2626',
};

function createColoredMapMarkerIcon(colorHex: string): L.DivIcon {
  return L.divIcon({
    className: 'covoiturage-map-pin',
    html: `<span style="display:block;width:16px;height:16px;border-radius:9999px;border:2px solid #ffffff;background:${colorHex};box-shadow:0 0 0 1px rgba(0,0,0,0.35),0 2px 5px rgba(0,0,0,0.35);"></span>`,
    iconSize: [16, 16],
    iconAnchor: [8, 8],
  });
}

export const DEPARTURE_MARKER_ICON = createColoredMapMarkerIcon(
  MARKER_COLORS.departure,
);
export const ARRIVAL_MARKER_ICON = createColoredMapMarkerIcon(
  MARKER_COLORS.arrival,
);

export function getDashboardSearchMarkerIcon(
  field: 'from' | 'to' | null,
): L.DivIcon {
  return field === 'to' ? ARRIVAL_MARKER_ICON : DEPARTURE_MARKER_ICON;
}

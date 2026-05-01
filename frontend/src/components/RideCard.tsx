import { MapPin, Calendar, Clock, Users, DollarSign, Navigation } from 'lucide-react';
import { Button } from './ui/button';
import { ImageWithFallback } from './figma/ImageWithFallback';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { BookingFlow } from './BookingFlow';
import type { ReservationDisplayState } from '../lib/api/reservations.display-state';

interface RideCardProps {
  ride: {
    id: string;
    driverName: string;
    driverImage: string;
    driverRating: number;
    from: string;
    to: string;
    date: string;
    time: string;
    availableSeats: number;
    price: number;
    isRecurring?: boolean;
    recurringDays?: string[];
    reservationId?: string;
    reservationDisplayState?: ReservationDisplayState;
    // Location coordinates for map
    departureLocation?: { name: string; lat: number; lng: number };
    arrivalLocation?: { name: string; lat: number; lng: number };
  };
  autoOpen?: boolean;
  onAutoOpened?: () => void;
  onReservationChanged?: () => void;
}

export function RideCard({
  ride,
  autoOpen = false,
  onAutoOpened,
  onReservationChanged,
}: RideCardProps) {
  const [showBooking, setShowBooking] = useState(false);
  const [showMap, setShowMap] = useState(false);

  // Stabilise les callbacks passes a BookingFlow : sans cela, useBookingWorkflow
  // re-fire son useEffect a chaque render parent et spamme
  // GET /reservations/trips/:tripId/me jusqu'au 429.
  const handleBookingClose = useCallback(() => {
    setShowBooking(false);
    onReservationChanged?.();
  }, [onReservationChanged]);
  const handleBookingWorkflowUpdated = useCallback(() => {
    onReservationChanged?.();
  }, [onReservationChanged]);

  useEffect(() => {
    if (!autoOpen) {
      return;
    }

    setShowBooking(true);
    onAutoOpened?.();
  }, [autoOpen, onAutoOpened]);

  const displayState = ride.reservationDisplayState;
  const isExpiredStatus = displayState === 'expired';
  const isPendingStatus = displayState === 'pending';

  const buttonState = useMemo(() => {
    if (!displayState || displayState === 'idle') {
      return {
        label: 'Reserver',
        disabled: false,
      };
    }

    if (displayState === 'pending') {
      return {
        label: 'En attente',
        disabled: true,
      };
    }

    if (
      displayState === 'accepted' ||
      displayState === 'payable' ||
      displayState === 'requires_action' ||
      displayState === 'processing'
    ) {
      return {
        label: 'Passer au paiement',
        disabled: false,
      };
    }

    if (displayState === 'paid') {
      return {
        label: 'Voir la réservation',
        disabled: false,
      };
    }

    if (displayState === 'expired') {
      return {
        label: 'Expirée',
        disabled: true,
      };
    }

    return {
      label: 'Reserver à nouveau',
      disabled: false,
    };
  }, [displayState]);

  // Calculate position for location on the visual map (normalized coordinates)
  const getMapPosition = (location: { lat: number; lng: number }) => {
    // Ottawa bounds approximately
    const minLng = -76.0;
    const maxLng = -75.4;
    const minLat = 45.2;
    const maxLat = 45.5;
    
    const x = ((location.lng - minLng) / (maxLng - minLng)) * 100;
    const y = ((maxLat - location.lat) / (maxLat - minLat)) * 100;
    
    return { x: Math.max(5, Math.min(95, x)), y: Math.max(5, Math.min(95, y)) };
  };

  // Default locations if not provided
  const defaultDeparture = ride.departureLocation || { 
    name: ride.from, 
    lat: 45.4545, 
    lng: -75.5036 
  };
  const defaultArrival = ride.arrivalLocation || { 
    name: ride.to, 
    lat: 45.4292, 
    lng: -75.6176 
  };

  return (
    <>
      <div className="flex h-full min-h-[560px] flex-col bg-card border border-border rounded-lg p-4 sm:p-5 hover:shadow-md transition-shadow">
        {/* Header with driver info */}
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <ImageWithFallback
              src={ride.driverImage}
              alt={ride.driverName}
              className="w-12 h-12 rounded-full object-cover"
            />
            <div>
              <p className="line-clamp-1 text-sm sm:text-base text-foreground">{ride.driverName}</p>
              <p className="text-xs text-muted-foreground">⭐ {ride.driverRating}</p>
            </div>
          </div>
          {ride.isRecurring && (
            <span className="px-2 py-1 bg-green-100 dark:bg-green-950/30 text-green-700 dark:text-green-400 text-xs rounded-full">
              Récurrent
            </span>
          )}
        </div>

        {/* Route */}
        <div className="space-y-2 mb-4">
          <div className="flex items-start gap-3">
            <div className="w-3 h-3 rounded-full bg-green-600 mt-1.5"></div>
            <div className="flex-1">
              <p className="text-sm text-muted-foreground">Départ</p>
              <p className="line-clamp-2 text-sm sm:text-base text-foreground">{ride.from}</p>
            </div>
          </div>
          <div className="flex items-start gap-3 ml-1.5">
            <div className="w-0.5 h-6 bg-border"></div>
          </div>
          <div className="flex items-start gap-3">
            <MapPin className="w-3 h-3 text-red-600 mt-1.5" />
            <div className="flex-1">
              <p className="text-sm text-muted-foreground">Arrivée</p>
              <p className="line-clamp-2 text-sm sm:text-base text-foreground">{ride.to}</p>
            </div>
          </div>
        </div>

        {/* Mini Map - Expandable */}
        {!showMap ? (
          <button
            onClick={() => setShowMap(true)}
            className="w-full mb-4 group"
          >
            <div className="relative h-32 bg-gradient-to-br from-blue-50 via-green-50 to-emerald-50 dark:from-blue-950/20 dark:via-green-950/20 dark:to-emerald-950/20 rounded-lg border border-border overflow-hidden transition-all group-hover:shadow-md">
              {/* Grid background */}
              <div className="absolute inset-0 opacity-10">
                <svg className="w-full h-full">
                  <defs>
                    <pattern id={`grid-${ride.id}`} width="20" height="20" patternUnits="userSpaceOnUse">
                      <path d="M 20 0 L 0 0 0 20" fill="none" stroke="currentColor" strokeWidth="1" />
                    </pattern>
                  </defs>
                  <rect width="100%" height="100%" fill={`url(#grid-${ride.id})`} />
                </svg>
              </div>

              {/* Route line */}
              <svg className="absolute inset-0 w-full h-full pointer-events-none">
                <defs>
                  <linearGradient id={`routeGradient-${ride.id}`} x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" style={{ stopColor: '#16a34a', stopOpacity: 1 }} />
                    <stop offset="100%" style={{ stopColor: '#dc2626', stopOpacity: 1 }} />
                  </linearGradient>
                </defs>
                <line
                  x1={`${getMapPosition(defaultDeparture).x}%`}
                  y1={`${getMapPosition(defaultDeparture).y}%`}
                  x2={`${getMapPosition(defaultArrival).x}%`}
                  y2={`${getMapPosition(defaultArrival).y}%`}
                  stroke={`url(#routeGradient-${ride.id})`}
                  strokeWidth="3"
                  strokeDasharray="6 3"
                />
              </svg>

              {/* Departure marker */}
              <div
                className="absolute transform -translate-x-1/2 -translate-y-1/2"
                style={{
                  left: `${getMapPosition(defaultDeparture).x}%`,
                  top: `${getMapPosition(defaultDeparture).y}%`,
                }}
              >
                <div className="w-6 h-6 bg-green-600 rounded-full flex items-center justify-center shadow-lg border-2 border-white dark:border-gray-800">
                  <MapPin className="w-3 h-3 text-white" />
                </div>
              </div>

              {/* Arrival marker */}
              <div
                className="absolute transform -translate-x-1/2 -translate-y-1/2"
                style={{
                  left: `${getMapPosition(defaultArrival).x}%`,
                  top: `${getMapPosition(defaultArrival).y}%`,
                }}
              >
                <div className="w-6 h-6 bg-red-600 rounded-full flex items-center justify-center shadow-lg border-2 border-white dark:border-gray-800">
                  <MapPin className="w-3 h-3 text-white" />
                </div>
              </div>

              {/* Overlay text */}
              <div className="absolute inset-0 flex items-center justify-center bg-black/0 group-hover:bg-black/5 transition-colors">
                <div className="flex items-center gap-2 text-xs text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity">
                  <Navigation className="w-4 h-4" />
                  <span>Voir l'itinéraire complet</span>
                </div>
              </div>
            </div>
          </button>
        ) : (
          <div className="mb-4">
            <div className="relative h-64 bg-gradient-to-br from-blue-50 via-green-50 to-emerald-50 dark:from-blue-950/20 dark:via-green-950/20 dark:to-emerald-950/20 rounded-lg border-2 border-border overflow-hidden shadow-inner">
              {/* Grid background */}
              <div className="absolute inset-0 opacity-10">
                <svg className="w-full h-full">
                  <defs>
                    <pattern id={`grid-expanded-${ride.id}`} width="30" height="30" patternUnits="userSpaceOnUse">
                      <path d="M 30 0 L 0 0 0 30" fill="none" stroke="currentColor" strokeWidth="1" />
                    </pattern>
                  </defs>
                  <rect width="100%" height="100%" fill={`url(#grid-expanded-${ride.id})`} />
                </svg>
              </div>

              {/* Route line */}
              <svg className="absolute inset-0 w-full h-full pointer-events-none">
                <defs>
                  <linearGradient id={`routeGradient-expanded-${ride.id}`} x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" style={{ stopColor: '#16a34a', stopOpacity: 1 }} />
                    <stop offset="100%" style={{ stopColor: '#dc2626', stopOpacity: 1 }} />
                  </linearGradient>
                </defs>
                <line
                  x1={`${getMapPosition(defaultDeparture).x}%`}
                  y1={`${getMapPosition(defaultDeparture).y}%`}
                  x2={`${getMapPosition(defaultArrival).x}%`}
                  y2={`${getMapPosition(defaultArrival).y}%`}
                  stroke={`url(#routeGradient-expanded-${ride.id})`}
                  strokeWidth="4"
                  strokeDasharray="8 4"
                  className="drop-shadow-lg"
                />
              </svg>

              {/* Departure marker */}
              <div
                className="absolute transform -translate-x-1/2 -translate-y-full"
                style={{
                  left: `${getMapPosition(defaultDeparture).x}%`,
                  top: `${getMapPosition(defaultDeparture).y}%`,
                }}
              >
                <div className="relative">
                  <div className="w-10 h-10 bg-green-600 rounded-full flex items-center justify-center shadow-xl border-4 border-white dark:border-gray-800">
                    <MapPin className="w-5 h-5 text-white" />
                  </div>
                  <div className="absolute top-full mt-2 left-1/2 -translate-x-1/2 bg-green-600 text-white px-3 py-1 rounded-lg shadow-lg whitespace-nowrap text-xs font-medium">
                    <div className="absolute -top-1 left-1/2 -translate-x-1/2 w-2 h-2 bg-green-600 rotate-45"></div>
                    {defaultDeparture.name}
                  </div>
                </div>
              </div>

              {/* Arrival marker */}
              <div
                className="absolute transform -translate-x-1/2 -translate-y-full"
                style={{
                  left: `${getMapPosition(defaultArrival).x}%`,
                  top: `${getMapPosition(defaultArrival).y}%`,
                }}
              >
                <div className="relative">
                  <div className="w-10 h-10 bg-red-600 rounded-full flex items-center justify-center shadow-xl border-4 border-white dark:border-gray-800">
                    <MapPin className="w-5 h-5 text-white" />
                  </div>
                  <div className="absolute top-full mt-2 left-1/2 -translate-x-1/2 bg-red-600 text-white px-3 py-1 rounded-lg shadow-lg whitespace-nowrap text-xs font-medium">
                    <div className="absolute -top-1 left-1/2 -translate-x-1/2 w-2 h-2 bg-red-600 rotate-45"></div>
                    {defaultArrival.name}
                  </div>
                </div>
              </div>
            </div>
            <button
              onClick={() => setShowMap(false)}
              className="w-full mt-2 text-xs text-center text-muted-foreground hover:text-foreground transition-colors"
            >
              Réduire la carte
            </button>
          </div>
        )}

        {/* Details */}
        <div className="grid grid-cols-2 gap-3 mb-4 text-sm">
          <div className="flex items-center gap-2 text-muted-foreground">
            <Calendar className="w-4 h-4" />
            <span className="text-xs sm:text-sm">{ride.date}</span>
          </div>
          <div className="flex items-center gap-2 text-muted-foreground">
            <Clock className="w-4 h-4" />
            <span className="text-xs sm:text-sm">{ride.time}</span>
          </div>
          <div className="flex items-center gap-2 text-muted-foreground">
            <Users className="w-4 h-4" />
            <span className="text-xs sm:text-sm">{ride.availableSeats} place{ride.availableSeats > 1 ? 's' : ''}</span>
          </div>
          <div className="flex items-center gap-2 text-green-600">
            <DollarSign className="w-4 h-4" />
            <span className="text-xs sm:text-sm">{ride.price}$</span>
          </div>
        </div>

        {/* Action button */}
        <Button
          onClick={() => setShowBooking(true)}
          disabled={buttonState.disabled}
          className={`mt-auto w-full ${
            isExpiredStatus
              ? 'bg-red-600 text-white hover:bg-red-700'
              : isPendingStatus
                ? 'bg-amber-500 text-white hover:bg-amber-600'
              : 'bg-green-600 hover:bg-green-700'
          }`}
        >
          {buttonState.label}
        </Button>
      </div>

      {/* Booking Flow Modal */}
      {showBooking && (
        <BookingFlow
          ride={ride}
          onClose={handleBookingClose}
          onWorkflowUpdated={handleBookingWorkflowUpdated}
        />
      )}
    </>
  );
}

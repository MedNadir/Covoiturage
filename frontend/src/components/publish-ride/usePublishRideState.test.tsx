import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { UiRide } from '../../lib/mappers/trip.mapper';
import { usePublishRideState } from './usePublishRideState';

function makeRide(overrides: Partial<UiRide> = {}): UiRide {
  return {
    id: overrides.id ?? 'ride-1',
    driverId: overrides.driverId ?? 'driver-1',
    driverName: overrides.driverName ?? 'Alice Doe',
    driverImage: overrides.driverImage ?? 'img',
    driverRating: overrides.driverRating ?? 5,
    from: overrides.from ?? 'Orleans',
    to: overrides.to ?? 'La Cite',
    date: overrides.date ?? 'mer. 01 avr.',
    time: overrides.time ?? '08:30',
    availableSeats: overrides.availableSeats ?? 2,
    totalSeats: overrides.totalSeats ?? 3,
    price: overrides.price ?? 15,
    departureLat: overrides.departureLat ?? 45.421,
    departureLng: overrides.departureLng ?? -75.69,
    destinationLat: overrides.destinationLat ?? 45.423,
    destinationLng: overrides.destinationLng ?? -75.65,
    status: overrides.status ?? 'ACTIVE',
    departureIso: overrides.departureIso ?? '2026-04-01T08:30:00.000Z',
    isRecurring: overrides.isRecurring,
    recurringDays: overrides.recurringDays ?? null,
    matchScore: overrides.matchScore,
  };
}

describe('usePublishRideState', () => {
  it('demarre publiable avec un trajet pre-rempli valide', () => {
    const { result } = renderHook(() => usePublishRideState(makeRide()));

    expect(result.current.addresses.departure.location).not.toBeNull();
    expect(result.current.addresses.destination.location).not.toBeNull();
    expect(result.current.firstBasicError).toBeUndefined();
    expect(result.current.firstSubmitError).toBeUndefined();
    expect(result.current.canPublish).toBe(true);
  });

  it('bloque quand les places disponibles sont inferieures a 1', () => {
    const { result } = renderHook(() => usePublishRideState());

    act(() => {
      result.current.setAvailableSeats(0);
    });

    expect(result.current.firstBasicError).toContain('au moins une place');
    expect(result.current.canProceedToItinerary).toBe(false);
    expect(result.current.canPublish).toBe(false);
  });

  it('exige des points Mapbox valides pour publier', () => {
    const { result } = renderHook(() => usePublishRideState());

    act(() => {
      result.current.handleAddressLabelChange('departure', 'Orleans');
      result.current.handleAddressLabelChange('destination', 'La Cite');
    });

    expect(result.current.validation.fieldErrors.departure).toContain('Mapbox');
    expect(result.current.validation.fieldErrors.destination).toContain('Mapbox');
    expect(result.current.firstSubmitError).toContain('Mapbox');
    expect(result.current.canPublish).toBe(false);
  });

  it('conserve le libelle saisi quand la localisation devient nulle', () => {
    const { result } = renderHook(() => usePublishRideState());

    act(() => {
      result.current.handleAddressLabelChange('departure', 'Orleans');
      result.current.handleAddressLocationSelect('departure', null);
    });

    expect(result.current.addresses.departure.label).toBe('Orleans');
    expect(result.current.addresses.departure.location).toBeNull();
  });

  it('gere les jours multi-jours et calcule les dates generees', () => {
    const { result } = renderHook(() => usePublishRideState());

    act(() => {
      result.current.setDate('2026-04-01');
      result.current.setTime('09:30');
      result.current.setIsRecurring(true);
      result.current.toggleRecurringDay('Lun');
      result.current.toggleRecurringDay('Mer');
    });

    expect(result.current.recurringDays.sort()).toEqual(['Lun', 'Mer']);
    expect(result.current.generatedRecurringDates).toHaveLength(2);

    act(() => {
      result.current.toggleRecurringDay('Mer');
    });

    expect(result.current.recurringDays).toEqual(['Lun']);
    expect(result.current.generatedRecurringDates).toHaveLength(1);
  });
});


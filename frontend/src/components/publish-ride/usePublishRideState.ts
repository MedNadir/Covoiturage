import { useMemo, useState } from 'react';
import type { UiRide } from '../../lib/mappers/trip.mapper';
import { generateMultiDayDates } from '../../lib/utils/recurring-dates';
import { toDateInputValue, toTimeInputValue } from '../../lib/utils/date';
import type {
  AddressPoint,
  AddressState,
  AddressFieldState,
  AddressTarget,
} from './address.model';

export type LocationPoint = AddressPoint;

export type PublishStep = 'basic' | 'itinerary';

export type PublishFormValidation = {
  basicErrors: string[];
  submitErrors: string[];
  fieldErrors: Partial<Record<AddressTarget, string>>;
};

function validatePublishForm(args: {
  date: string;
  time: string;
  availableSeats: number;
  addresses: AddressState;
  isRecurring: boolean;
  recurringDays: string[];
  generatedRecurringDates: string[];
}): PublishFormValidation {
  const basicErrors: string[] = [];
  const submitErrors: string[] = [];
  const fieldErrors: PublishFormValidation['fieldErrors'] = {};

  if (!args.date.trim()) basicErrors.push('La date est requise.');
  if (!args.time.trim()) basicErrors.push('L heure est requise.');
  if (!Number.isInteger(args.availableSeats) || args.availableSeats < 1) {
    basicErrors.push('Indique au moins une place disponible.');
  }
  if (args.isRecurring && args.recurringDays.length === 0) {
    basicErrors.push('Selectionne au moins un jour.');
  }

  if (!args.addresses.departure.location || !args.addresses.destination.location) {
    submitErrors.push('Selectionne un lieu propose par Mapbox pour depart et arrivee');

    if (!args.addresses.departure.location) {
      fieldErrors.departure =
        'Selectionne un lieu valide dans la liste Mapbox pour le depart.';
    }
    if (!args.addresses.destination.location) {
      fieldErrors.destination =
        'Selectionne un lieu valide dans la liste Mapbox pour l arrivee.';
    }
  }
  if (args.isRecurring && args.generatedRecurringDates.length === 0) {
    submitErrors.push(
      'Impossible de generer les dates pour les jours selectionnes.',
    );
  }

  return { basicErrors, submitErrors, fieldErrors };
}

export function usePublishRideState(rideData?: UiRide | null) {
  const initialAvailableSeats = Math.max(1, rideData?.availableSeats ?? 1);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [step, setStep] = useState<PublishStep>('basic');
  const [mapPickTarget, setMapPickTarget] = useState<AddressTarget>('departure');
  const [isRecurring, setIsRecurring] = useState(false);
  const [recurringDays, setRecurringDays] = useState<string[]>([]);

  const [addresses, setAddresses] = useState<AddressState>({
    departure: {
      label: rideData?.from || '',
      location: rideData
        ? {
            label: rideData.from,
            latitude: rideData.departureLat,
            longitude: rideData.departureLng,
          }
        : null,
    },
    destination: {
      label: rideData?.to || '',
      location: rideData
        ? {
            label: rideData.to,
            latitude: rideData.destinationLat,
            longitude: rideData.destinationLng,
          }
        : null,
    },
  });

  const [date, setDate] = useState(toDateInputValue(rideData?.departureIso));
  const [time, setTime] = useState(toTimeInputValue(rideData?.departureIso));
  const [availableSeats, setAvailableSeats] = useState(initialAvailableSeats);
  const [price, setPrice] = useState(rideData?.price || 0);

  const generatedRecurringDates = useMemo(() => {
    if (!isRecurring || recurringDays.length === 0 || !date || !time) {
      return [];
    }
    return generateMultiDayDates(date, time, recurringDays);
  }, [isRecurring, recurringDays, date, time]);

  const validation = useMemo(
    () =>
      validatePublishForm({
        date,
        time,
        availableSeats,
        addresses,
        isRecurring,
        recurringDays,
        generatedRecurringDates,
      }),
    [
      date,
      time,
      availableSeats,
      addresses,
      isRecurring,
      recurringDays,
      generatedRecurringDates,
    ],
  );

  const firstBasicError = validation.basicErrors[0];
  const firstSubmitError = validation.submitErrors[0];

  const canProceedToItinerary = useMemo(
    () => !firstBasicError,
    [firstBasicError],
  );

  const canPublish = useMemo(
    () => !firstBasicError && !firstSubmitError,
    [firstBasicError, firstSubmitError],
  );

  const activePoint = addresses[mapPickTarget].location;

  const toggleRecurringDay = (day: string) => {
    setRecurringDays((previous) =>
      previous.includes(day)
        ? previous.filter((entry) => entry !== day)
        : [...previous, day],
    );
  };

  const updateAddress = (
    target: AddressTarget,
    next: Partial<AddressFieldState>,
  ) => {
    setAddresses((prev) => ({
      ...prev,
      [target]: {
        ...prev[target],
        ...next,
      },
    }));
  };

  const handleAddressLabelChange = (
    target: AddressTarget,
    value: string,
  ) => {
    setAddresses((prev) => ({
      ...prev,
      [target]: {
        ...prev[target],
        label: value,
        location: value.trim() ? prev[target].location : null,
      },
    }));
  };

  const handleAddressLocationSelect = (
    target: AddressTarget,
    location: AddressPoint | null,
  ) => {
    if (location) {
      updateAddress(target, { location, label: location.label });
    } else {
      updateAddress(target, { location: null });
    }
    if (location) {
      setMapPickTarget(target);
    }
  };

  const handleActivePointChange = (point: LocationPoint | null) => {
    updateAddress(mapPickTarget, {
      location: point,
      label: point?.label || '',
    });
  };

  const handleResetActivePoint = () => {
    updateAddress(mapPickTarget, { location: null, label: '' });
  };

  return {
    isSubmitting,
    setIsSubmitting,
    step,
    setStep,
    mapPickTarget,
    setMapPickTarget,
    firstBasicError,
    firstSubmitError,
    isRecurring,
    setIsRecurring,
    recurringDays,
    setRecurringDays,
    toggleRecurringDay,
    addresses,
    updateAddress,
    handleAddressLabelChange,
    handleAddressLocationSelect,
    date,
    setDate,
    time,
    setTime,
    availableSeats,
    setAvailableSeats,
    price,
    setPrice,
    generatedRecurringDates,
    validation,
    canProceedToItinerary,
    canPublish,
    activePoint,
    handleActivePointChange,
    handleResetActivePoint,
  };
}

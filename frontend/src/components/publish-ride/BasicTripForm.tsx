import { AddressFieldsSection } from './AddressFieldsSection';
import { DateTimeSection } from './DateTimeSection';
import { RecurringSection } from './RecurringSection';
import { SeatsAndPriceSection } from './SeatsAndPriceSection';
import type { AddressPoint, AddressState, AddressTarget } from './address.model';

interface BasicTripFormProps {
  addresses: AddressState;
  addressFieldErrors: {
    departure?: string;
    destination?: string;
  };
  onAddressLabelChange: (target: AddressTarget, value: string) => void;
  onAddressLocationSelect: (target: AddressTarget, location: AddressPoint | null) => void;
  date: string;
  time: string;
  onDateChange: (value: string) => void;
  onTimeChange: (value: string) => void;
  isRecurring: boolean;
  recurringDays: string[];
  onRecurringChange: (value: boolean) => void;
  onToggleRecurringDay: (day: string) => void;
  generatedRecurringDates: string[];
  availableSeats: number;
  price: number;
  onAvailableSeatsChange: (value: number) => void;
  onPriceChange: (value: number) => void;
  isSubmitting: boolean;
  editMode: boolean;
  onCancel: () => void;
  onNext: () => void;
  canProceedToItinerary: boolean;
  onDelete?: () => void;
}

export function BasicTripForm({
  addresses,
  addressFieldErrors,
  onAddressLabelChange,
  onAddressLocationSelect,
  date,
  time,
  onDateChange,
  onTimeChange,
  isRecurring,
  recurringDays,
  onRecurringChange,
  onToggleRecurringDay,
  generatedRecurringDates,
  availableSeats,
  price,
  onAvailableSeatsChange,
  onPriceChange,
  isSubmitting,
  editMode,
  onCancel,
  onNext,
  canProceedToItinerary,
  onDelete,
}: BasicTripFormProps) {
  return (
    <>
      <AddressFieldsSection
        addresses={addresses}
        addressFieldErrors={addressFieldErrors}
        onAddressLabelChange={onAddressLabelChange}
        onAddressLocationSelect={onAddressLocationSelect}
      />

      <DateTimeSection
        date={date}
        time={time}
        onDateChange={onDateChange}
        onTimeChange={onTimeChange}
      />

      <RecurringSection
        isRecurring={isRecurring}
        recurringDays={recurringDays}
        generatedRecurringDates={generatedRecurringDates}
        onRecurringChange={onRecurringChange}
        onToggleRecurringDay={onToggleRecurringDay}
      />

      <SeatsAndPriceSection
        availableSeats={availableSeats}
        price={price}
        isSubmitting={isSubmitting}
        editMode={editMode}
        onAvailableSeatsChange={onAvailableSeatsChange}
        onPriceChange={onPriceChange}
        onCancel={onCancel}
        onNext={onNext}
        canProceedToItinerary={canProceedToItinerary}
        onDelete={onDelete}
      />
    </>
  );
}

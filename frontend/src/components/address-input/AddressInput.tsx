import { MapPin } from 'lucide-react';
import type { KeyboardEventHandler } from 'react';
import { Input } from '../ui/input';

interface AddressInputProps {
  id: string;
  dropdownId: string;
  placeholder: string;
  value: string;
  iconColorClassName: string;
  isDropdownOpen: boolean;
  onFocus: () => void;
  onChange: (value: string) => void;
  onKeyDown: KeyboardEventHandler<HTMLInputElement>;
}

export function AddressInput({
  id,
  dropdownId,
  placeholder,
  value,
  iconColorClassName,
  isDropdownOpen,
  onFocus,
  onChange,
  onKeyDown,
}: AddressInputProps) {
  return (
    <div className="relative">
      <MapPin
        className={`absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 ${iconColorClassName}`}
      />
      <Input
        id={id}
        role="combobox"
        aria-controls={dropdownId}
        aria-expanded={isDropdownOpen}
        aria-autocomplete="list"
        placeholder={placeholder}
        value={value}
        onFocus={onFocus}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onKeyDown}
        className="pl-9"
      />
    </div>
  );
}


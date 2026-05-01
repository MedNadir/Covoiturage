export const ADDRESS_TARGETS = ['departure', 'destination'] as const;

export type AddressTarget = (typeof ADDRESS_TARGETS)[number];

export type AddressPoint = {
  label: string;
  latitude: number;
  longitude: number;
};

export type AddressFieldState = {
  label: string;
  location: AddressPoint | null;
};

export type AddressState = Record<AddressTarget, AddressFieldState>;


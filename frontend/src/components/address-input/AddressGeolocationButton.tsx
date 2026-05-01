import { LocateFixed } from 'lucide-react';

interface AddressGeolocationButtonProps {
  isLocating: boolean;
  onClick: () => void;
}

export function AddressGeolocationButton({
  isLocating,
  onClick,
}: AddressGeolocationButtonProps) {
  return (
    <div className="mt-2 flex items-center gap-3">
      <button
        type="button"
        onClick={onClick}
        disabled={isLocating}
        className="inline-flex items-center gap-2 text-sm text-green-700 hover:text-green-800 disabled:opacity-60"
      >
        <LocateFixed className="h-4 w-4" />
        {isLocating ? 'Localisation en cours...' : 'Utiliser ma position actuelle'}
      </button>
    </div>
  );
}


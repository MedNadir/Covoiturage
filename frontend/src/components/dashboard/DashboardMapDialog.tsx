import type { RefObject } from 'react';
import { Button } from '../ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';
import type { SearchFieldTarget } from '../../hooks/useDashboardSearch';

interface DashboardMapDialogProps {
  mapDialogField: SearchFieldTarget | null;
  mapContainerRef: RefObject<HTMLDivElement | null>;
  mapPoint: { lat: number; lng: number } | null;
  isApplyingMapPoint: boolean;
  onClose: () => void;
  onApply: () => void;
}

export function DashboardMapDialog({
  mapDialogField,
  mapContainerRef,
  mapPoint,
  isApplyingMapPoint,
  onClose,
  onApply,
}: DashboardMapDialogProps) {
  return (
    <Dialog
      open={mapDialogField !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Selectionner un point sur la carte</DialogTitle>
          <DialogDescription>
            Double-cliquez sur la carte pour choisir l&apos;adresse de{' '}
            {mapDialogField === 'from' ? 'depart' : "d'arrivee"}.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div
            ref={mapContainerRef}
            className="h-[360px] w-full overflow-hidden rounded-xl border border-border"
          />
          <div className="rounded-lg border border-border bg-muted/20 px-3 py-2 text-sm text-muted-foreground">
            {mapPoint
              ? `Point choisi: ${mapPoint.lat.toFixed(5)}, ${mapPoint.lng.toFixed(5)}`
              : 'Aucun point choisi'}
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Annuler
            </Button>
            <Button
              type="button"
              onClick={onApply}
              disabled={!mapPoint || isApplyingMapPoint}
              className="bg-emerald-600 hover:bg-emerald-700"
            >
              {isApplyingMapPoint ? 'Application...' : 'Utiliser ce point'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

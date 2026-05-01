import { useState } from 'react';
import { CalendarClock, Clock3, MapPin, MoreVertical, Pencil, Trash2 } from 'lucide-react';
import { Button } from './ui/button';
import { Card } from './ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './ui/dropdown-menu';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from './ui/alert-dialog';
import type { DriverRideGroup } from '../lib/utils/group-driver-rides';
import { WEEK_DAYS } from '../lib/utils/group-driver-rides';

interface MyTripCompactCardProps {
  group: DriverRideGroup;
  onEdit: () => void;
  onDeleteOccurrence: () => void;
  onDeleteGroup?: () => void;
}

export function MyTripCompactCard({ group, onEdit, onDeleteOccurrence, onDeleteGroup }: MyTripCompactCardProps) {
  const occurrenceCount = group.rides.length;
  const hasGroupDelete = occurrenceCount > 1 && !!onDeleteGroup;
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [isDeleteOccurrenceDialogOpen, setIsDeleteOccurrenceDialogOpen] = useState(false);
  const [isDeleteGroupDialogOpen, setIsDeleteGroupDialogOpen] = useState(false);

  const handleEditClick = () => {
    if (!hasGroupDelete) {
      onEdit();
      return;
    }
    setIsEditDialogOpen(true);
  };

  const handleDeleteOccurrenceClick = () => {
    if (!hasGroupDelete) {
      onDeleteOccurrence();
      return;
    }
    setIsDeleteOccurrenceDialogOpen(true);
  };

  const handleDeleteGroupClick = () => {
    if (!hasGroupDelete || !onDeleteGroup) return;
    setIsDeleteGroupDialogOpen(true);
  };

  return (
    <>
      <Card className="h-full w-full border border-green-200 bg-green-50/40 p-6 shadow-sm">
        <div className="flex h-full flex-col gap-4">
          <p className="min-h-[64px] break-words text-2xl font-semibold leading-tight text-foreground md:text-xl">
            <MapPin className="mr-1 inline h-4 w-4 text-green-500" />
            <span>{group.from}</span>
            <span className="mx-2 whitespace-nowrap text-muted-foreground">→</span>
            <MapPin className="mr-1 inline h-4 w-4 text-red-500" />
            <span>{group.to}</span>
          </p>

          <div className="flex items-center gap-4 text-base text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <CalendarClock className="h-4 w-4" />
              {group.isRecurring ? 'Multi-jours' : 'Ponctuel'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Clock3 className="h-4 w-4" />
              {group.time}
            </span>
            {occurrenceCount > 1 && (
              <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-700">
                {occurrenceCount} occurrences
              </span>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {WEEK_DAYS.map((day) => {
              const active = group.activeDays.includes(day);
              return (
                <span
                  key={day}
                  className={`rounded-xl px-3 py-1.5 text-sm font-semibold ${
                    active ? 'bg-green-600 text-white' : 'bg-slate-200 text-slate-500'
                  }`}
                >
                  {day}
                </span>
              );
            })}
          </div>

          <div className="mt-auto border-t border-green-200 pt-5">
            {occurrenceCount > 1 && (
              <p className="mb-2 text-xs text-muted-foreground">
                Ce groupe contient plusieurs dates. Modifier agit sur la prochaine occurrence; pour supprimer, choisis
                occurrence ou groupe.
              </p>
            )}
            <div className="flex items-center justify-between gap-3">
              <p className="text-xl font-semibold text-foreground">
                {group.availableSeats} place{group.availableSeats > 1 ? 's' : ''} - {group.price}$ /place
              </p>

              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-10 border-green-500 px-5 text-sm text-green-700 hover:bg-green-100"
                  onClick={handleEditClick}
                >
                  <Pencil className="mr-1 h-4 w-4" />
                  Modifier
                </Button>

                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-10 w-10 border-red-400 text-red-600 hover:bg-red-50"
                      aria-label="Actions de suppression"
                    >
                      <MoreVertical className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-56">
                    <DropdownMenuLabel>Actions de suppression</DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      variant="destructive"
                      onSelect={(event) => {
                        event.preventDefault();
                        handleDeleteOccurrenceClick();
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                      {hasGroupDelete
                        ? 'Supprimer la prochaine occurrence'
                        : 'Supprimer le trajet'}
                    </DropdownMenuItem>
                    {hasGroupDelete && (
                      <DropdownMenuItem
                        variant="destructive"
                        onSelect={(event) => {
                          event.preventDefault();
                          handleDeleteGroupClick();
                        }}
                      >
                        <Trash2 className="h-4 w-4" />
                        Supprimer tout le groupe
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>
          </div>
        </div>
      </Card>

      <AlertDialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Modifier une occurrence</AlertDialogTitle>
            <AlertDialogDescription>
              Cette action ouvre l edition de la prochaine occurrence de ce groupe.
              La modification n est pas appliquee a toutes les dates.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setIsEditDialogOpen(false);
                onEdit();
              }}
            >
              Modifier la prochaine occurrence
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={isDeleteOccurrenceDialogOpen}
        onOpenChange={setIsDeleteOccurrenceDialogOpen}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer une occurrence</AlertDialogTitle>
            <AlertDialogDescription>
              Seule la prochaine occurrence sera supprimee. Les autres dates du groupe
              restent actives.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 hover:bg-red-700"
              onClick={() => {
                setIsDeleteOccurrenceDialogOpen(false);
                onDeleteOccurrence();
              }}
            >
              Supprimer cette occurrence
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={isDeleteGroupDialogOpen} onOpenChange={setIsDeleteGroupDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer tout le groupe</AlertDialogTitle>
            <AlertDialogDescription>
              Toutes les occurrences visibles sur cette carte seront supprimees.
              Cette action est irreversible.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 hover:bg-red-700"
              onClick={() => {
                setIsDeleteGroupDialogOpen(false);
                onDeleteGroup?.();
              }}
            >
              Supprimer toutes les occurrences
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

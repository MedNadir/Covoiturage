import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { RideCard } from './RideCard';
import { Button } from './ui/button';
import { Card } from './ui/card';
import type { PassengerRideCardDto } from '../lib/mappers/passenger-ride-card.mapper';

type DashboardListProps = {
  title: string;
  subtitle: string;
  sectionId?: string;
  rides: PassengerRideCardDto[];
  autoOpenTripId: string | null;
  onAutoOpened: () => void;
  onReservationChanged?: () => void;
};

export function DashboardList({
  title,
  subtitle,
  sectionId,
  rides,
  autoOpenTripId,
  onAutoOpened,
  onReservationChanged,
}: DashboardListProps) {
  const horizontalListRef = useRef<HTMLDivElement | null>(null);
  const [isOverflowing, setIsOverflowing] = useState(false);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const handleHorizontalScroll = (direction: 'left' | 'right') => {
    const container = horizontalListRef.current;
    if (!container) return;

    const scrollOffset = Math.max(container.clientWidth * 0.85, 280);
    container.scrollBy({
      left: direction === 'left' ? -scrollOffset : scrollOffset,
      behavior: 'smooth',
    });
  };

  useEffect(() => {
    const container = horizontalListRef.current;
    if (!container) return;

    const updateScrollState = () => {
      const hasOverflow = container.scrollWidth - container.clientWidth > 2;
      const leftPossible = container.scrollLeft > 2;
      const rightPossible =
        container.scrollLeft + container.clientWidth < container.scrollWidth - 2;

      setIsOverflowing(hasOverflow);
      setCanScrollLeft(hasOverflow && leftPossible);
      setCanScrollRight(hasOverflow && rightPossible);
    };

    updateScrollState();

    container.addEventListener('scroll', updateScrollState);
    const resizeObserver = new ResizeObserver(updateScrollState);
    resizeObserver.observe(container);
    window.addEventListener('resize', updateScrollState);

    return () => {
      container.removeEventListener('scroll', updateScrollState);
      resizeObserver.disconnect();
      window.removeEventListener('resize', updateScrollState);
    };
  }, [rides.length]);

  return (
    <div id={sectionId} className="mb-8">
      <h2 className="mb-1 text-foreground">{title}</h2>
      <p className="mb-4 text-muted-foreground">{subtitle}</p>
      {rides.length === 0 ? (
        <Card className="p-6 text-muted-foreground">Aucun element</Card>
      ) : (
        <div className="relative w-full">
          <div ref={horizontalListRef} className="no-scrollbar w-full overflow-x-auto pb-2">
            <div className="flex min-w-max gap-4 sm:gap-6">
              {rides.map((ride) => (
                <div
                  key={`${title}-${ride.id}`}
                  className="h-full w-[320px] shrink-0 sm:w-[360px] lg:w-[390px]"
                >
                  <RideCard
                    ride={ride}
                    autoOpen={autoOpenTripId === ride.id}
                    onAutoOpened={onAutoOpened}
                    onReservationChanged={onReservationChanged}
                  />
                </div>
              ))}
            </div>
          </div>

          {isOverflowing && (
            <>
              <div className="pointer-events-none absolute inset-y-0 left-0 w-12 bg-gradient-to-r from-background to-transparent" />
              <div className="pointer-events-none absolute inset-y-0 right-0 w-12 bg-gradient-to-l from-background to-transparent" />

              <Button
                type="button"
                variant="secondary"
                size="icon"
                onClick={() => handleHorizontalScroll('left')}
                disabled={!canScrollLeft}
                className="absolute -left-8 top-1/2 z-20 h-14 w-14 -translate-y-1/2 rounded-full shadow-md"
                aria-label={`Faire defiler ${title} vers la gauche`}
              >
                <ChevronLeft className="h-7 w-7" />
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="icon"
                onClick={() => handleHorizontalScroll('right')}
                disabled={!canScrollRight}
                className="absolute -right-8 top-1/2 z-20 h-14 w-14 -translate-y-1/2 rounded-full shadow-md"
                aria-label={`Faire defiler ${title} vers la droite`}
              >
                <ChevronRight className="h-7 w-7" />
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

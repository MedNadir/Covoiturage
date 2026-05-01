import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ReservationStatus } from '@prisma/client';
import { ConversationService } from './conversation.service';

describe('ConversationService', () => {
  const prisma = {
    reservation: {
      findUnique: jest.fn(),
    },
    conversation: {
      upsert: jest.fn(),
      findUnique: jest.fn(),
    },
  } as any;

  const service = new ConversationService(prisma);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('refuses messaging when reservation is pending', async () => {
    prisma.reservation.findUnique.mockResolvedValue({
      id: 'r1',
      status: ReservationStatus.PENDING,
      passengerId: 'p1',
      tripId: 't1',
      trip: { id: 't1', driverId: 'd1', departureLabel: 'A', destinationLabel: 'B' },
      passenger: { id: 'p1', firstName: 'P', lastName: 'One', email: 'p@test.com', profileImageUrl: null },
    });

    await expect(service.ensureConversationForReservation('p1', 'r1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('creates or reuses conversation when reservation is accepted_payment_pending', async () => {
    prisma.reservation.findUnique.mockResolvedValue({
      id: 'r2',
      status: ReservationStatus.ACCEPTED_PAYMENT_PENDING,
      passengerId: 'p1',
      tripId: 't1',
      trip: { id: 't1', driverId: 'd1', departureLabel: 'A', destinationLabel: 'B' },
      passenger: { id: 'p1', firstName: 'P', lastName: 'One', email: 'p@test.com', profileImageUrl: null },
    });
    prisma.conversation.upsert.mockResolvedValue({ id: 'c1', reservationId: 'r2' });

    const result = await service.ensureConversationForReservation('p1', 'r2');

    expect(prisma.conversation.upsert).toHaveBeenCalledTimes(1);
    expect(prisma.conversation.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { reservationId: 'r2' },
      }),
    );
    expect(result.id).toBe('c1');
  });

  it('allows confirmed reservation', async () => {
    prisma.reservation.findUnique.mockResolvedValue({
      id: 'r3',
      status: ReservationStatus.CONFIRMED,
      passengerId: 'p1',
      tripId: 't1',
      trip: { id: 't1', driverId: 'd1', departureLabel: 'A', destinationLabel: 'B' },
      passenger: { id: 'p1', firstName: 'P', lastName: 'One', email: 'p@test.com', profileImageUrl: null },
    });
    prisma.conversation.upsert.mockResolvedValue({ id: 'c2', reservationId: 'r3' });

    const result = await service.ensureConversationForReservation('d1', 'r3');

    expect(result.id).toBe('c2');
  });

  it('forbids access by non participant', async () => {
    prisma.reservation.findUnique.mockResolvedValue({
      id: 'r4',
      status: ReservationStatus.CONFIRMED,
      passengerId: 'p1',
      tripId: 't1',
      trip: { id: 't1', driverId: 'd1', departureLabel: 'A', destinationLabel: 'B' },
      passenger: { id: 'p1', firstName: 'P', lastName: 'One', email: 'p@test.com', profileImageUrl: null },
    });

    await expect(service.ensureConversationForReservation('x1', 'r4')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});

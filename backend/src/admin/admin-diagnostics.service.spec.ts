import { PaymentStatus, ReservationStatus, SeatHoldStatus } from '@prisma/client';
import { AdminDiagnosticsService } from './admin-diagnostics.service';

describe('AdminDiagnosticsService', () => {
  it('builds diagnostics sections from real domain checks', async () => {
    const prisma = {
      payment: {
        findMany: jest
          .fn()
          .mockResolvedValueOnce([{ id: 'p1', status: PaymentStatus.succeeded, reservation: { status: ReservationStatus.PENDING } }])
          .mockResolvedValueOnce([{ id: 'p2', status: PaymentStatus.pending }]),
      },
      seatHold: {
        findMany: jest.fn().mockResolvedValue([{ id: 'h1', status: SeatHoldStatus.active }]),
      },
      conversation: {
        findMany: jest.fn().mockResolvedValue([{ id: 'c1', reservation: { status: ReservationStatus.CANCELLED } }]),
      },
      $queryRaw: jest.fn().mockResolvedValue([{ id: 't1', totalSeats: 4, bookedSeats: 3, availableSeats: 0 }]),
    } as any;

    const service = new AdminDiagnosticsService(prisma);

    const result = await service.getDiagnostics(20);

    expect(result.sections.paymentsSucceededReservationNotConfirmed.count).toBe(1);
    expect(result.sections.cancelledReservationWithInFlightPayment.count).toBe(1);
    expect(result.sections.expiredSeatHoldsStillActive.count).toBe(1);
    expect(result.sections.tripInventoryInconsistencies.count).toBe(1);
    expect(result.sections.conversationStatusMismatches.count).toBe(1);
  });
});

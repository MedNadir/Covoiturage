import { Injectable } from '@nestjs/common';
import { PaymentStatus, ReservationStatus, SeatHoldStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

type TripInventoryAnomaly = {
  id: string;
  totalSeats: number;
  bookedSeats: number;
  availableSeats: number;
};

const IN_FLIGHT_PAYMENT_STATUSES: PaymentStatus[] = [
  PaymentStatus.pending,
  PaymentStatus.processing,
  PaymentStatus.requires_action,
];

@Injectable()
export class AdminDiagnosticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getDiagnostics(limit?: number) {
    const safeLimit =
      Number.isInteger(limit) && Number(limit) > 0
        ? Math.min(Number(limit), 100)
        : 30;

    const now = new Date();

    const [
      paymentsSucceededReservationNotConfirmed,
      cancelledReservationWithInFlightPayment,
      expiredSeatHoldsStillActive,
      tripInventoryInconsistencies,
      conversationStatusMismatches,
    ] = await Promise.all([
      this.prisma.payment.findMany({
        where: {
          status: PaymentStatus.succeeded,
          reservationId: { not: null },
          reservation: {
            status: { not: ReservationStatus.CONFIRMED },
          },
        },
        select: {
          id: true,
          status: true,
          paymentIntentId: true,
          reservationId: true,
          updatedAt: true,
          reservation: {
            select: {
              status: true,
            },
          },
        },
        orderBy: { updatedAt: 'desc' },
        take: safeLimit,
      }),
      this.prisma.payment.findMany({
        where: {
          status: { in: IN_FLIGHT_PAYMENT_STATUSES },
          reservation: {
            status: ReservationStatus.CANCELLED,
          },
        },
        select: {
          id: true,
          status: true,
          paymentIntentId: true,
          reservationId: true,
          updatedAt: true,
        },
        orderBy: { updatedAt: 'desc' },
        take: safeLimit,
      }),
      this.prisma.seatHold.findMany({
        where: {
          status: SeatHoldStatus.active,
          expiresAt: { lt: now },
        },
        select: {
          id: true,
          tripId: true,
          userId: true,
          paymentIntentId: true,
          expiresAt: true,
        },
        orderBy: { expiresAt: 'asc' },
        take: safeLimit,
      }),
      this.prisma.$queryRaw<TripInventoryAnomaly[]>`
        SELECT
          t."id",
          t."totalSeats",
          t."bookedSeats",
          t."availableSeats"
        FROM "Trip" t
        WHERE t."totalSeats" IS NOT NULL
          AND t."totalSeats" <> (t."bookedSeats" + t."availableSeats")
        ORDER BY t."updatedAt" DESC
        LIMIT ${safeLimit}
      `,
      this.prisma.conversation.findMany({
        where: {
          reservation: {
            status: {
              notIn: [
                ReservationStatus.ACCEPTED_PAYMENT_PENDING,
                ReservationStatus.CONFIRMED,
              ],
            },
          },
        },
        select: {
          id: true,
          reservationId: true,
          status: true,
          reservation: {
            select: {
              status: true,
            },
          },
          updatedAt: true,
        },
        orderBy: { updatedAt: 'desc' },
        take: safeLimit,
      }),
    ]);

    return {
      generatedAt: new Date().toISOString(),
      sections: {
        paymentsSucceededReservationNotConfirmed: {
          count: paymentsSucceededReservationNotConfirmed.length,
          items: paymentsSucceededReservationNotConfirmed,
        },
        cancelledReservationWithInFlightPayment: {
          count: cancelledReservationWithInFlightPayment.length,
          items: cancelledReservationWithInFlightPayment,
        },
        expiredSeatHoldsStillActive: {
          count: expiredSeatHoldsStillActive.length,
          items: expiredSeatHoldsStillActive,
        },
        tripInventoryInconsistencies: {
          count: tripInventoryInconsistencies.length,
          items: tripInventoryInconsistencies,
        },
        conversationStatusMismatches: {
          count: conversationStatusMismatches.length,
          items: conversationStatusMismatches,
        },
      },
    };
  }
}

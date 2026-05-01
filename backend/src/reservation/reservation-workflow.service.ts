import { Injectable, NotFoundException } from '@nestjs/common';
import { ReservationStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ReservationCommandService } from './reservation-command.service';
import { ReservationReadModelService } from './reservation-read-model.service';
import { ReservationSeatService } from './reservation-seat.service';
import type {
  ReservationWithPayment,
  ReservationWorkflowResponse,
} from './reservation.types';

/**
 * ReservationWorkflowService
 *
 * Rôle :
 *   Vue côté passager : expose l'état de réservation pour un (passenger, trip)
 *   sous forme d'un DTO autoporteur (canPay, canCancel, paymentStatus,
 *   nextAction, displayState…). C'est le "view-model" consommé par
 *   BookingFlow côté frontend.
 *
 * Pourquoi un service dédié :
 *   - Centraliser la logique d'affichage (états composés réservation+paiement)
 *     pour ne pas dupliquer côté frontend et éviter les divergences.
 *   - Avant de calculer la vue, on déclenche `expireAcceptedReservations`
 *     pour purger les réservations dont la fenêtre paiement est dépassée.
 */
@Injectable()
export class ReservationWorkflowService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly commandService: ReservationCommandService,
    private readonly seatService: ReservationSeatService,
    private readonly readModels: ReservationReadModelService,
  ) {}

  async getReservationWorkflowForTrip(
    passengerId: string,
    tripId: string,
  ): Promise<ReservationWorkflowResponse> {
    await this.commandService.expireAcceptedReservations();

    const reservation = await this.prisma.reservation.findUnique({
      where: {
        passengerId_tripId: {
          passengerId,
          tripId,
        },
      },
      include: {
        payment: {
          select: { status: true },
        },
      },
    });

    if (!reservation) {
      const remainingSeats = await this.seatService.getRemainingSeats(tripId);
      return this.readModels.buildEmptyWorkflowResponse(remainingSeats);
    }

    return this.buildWorkflowForReservation(reservation);
  }

  async getReservationWorkflowById(
    passengerId: string,
    reservationId: string,
  ): Promise<ReservationWorkflowResponse> {
    await this.commandService.expireAcceptedReservations();

    const reservation = await this.prisma.reservation.findUnique({
      where: { id: reservationId },
      include: {
        payment: {
          select: { status: true },
        },
      },
    });

    if (!reservation || reservation.passengerId !== passengerId) {
      throw new NotFoundException('Reservation introuvable');
    }

    return this.buildWorkflowForReservation(reservation);
  }

  private async buildWorkflowForReservation(
    reservation: ReservationWithPayment,
  ): Promise<ReservationWorkflowResponse> {
    const normalizedStatus = await this.seatService.normalizeAcceptedReservationStatus(
      reservation.id,
      reservation.status,
      reservation.expiresAt,
    );

    if (normalizedStatus !== reservation.status) {
      reservation.status = normalizedStatus;
      if (normalizedStatus === ReservationStatus.EXPIRED) {
        reservation.expiresAt = null;
      }
    }

    const remainingSeats = await this.seatService.getRemainingSeats(
      reservation.tripId,
    );
    return this.readModels.buildWorkflowResponse(reservation, remainingSeats);
  }
}

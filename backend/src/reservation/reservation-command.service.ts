import { Injectable } from '@nestjs/common';
import { Reservation } from '@prisma/client';
import type { CreateReservationOptions, ReservationWorkflowResponse } from './reservation.types';
import { ReservationCancelService } from './reservation-cancel.service';
import { ReservationCreationService } from './reservation-creation.service';
import { ReservationExpirationService } from './reservation-expiration.service';
import { ReservationTransitionService } from './reservation-transition.service';

@Injectable()
export class ReservationCommandService {
  constructor(
    private readonly creationService: ReservationCreationService,
    private readonly transitionService: ReservationTransitionService,
    private readonly cancelService: ReservationCancelService,
    private readonly expirationService: ReservationExpirationService,
  ) {}

  createOrReuseReservationWorkflow(
    passengerId: string,
    tripId: string,
    seats = 1,
    options?: CreateReservationOptions,
  ): Promise<ReservationWorkflowResponse> {
    return this.creationService.createOrReuseReservationWorkflow(
      passengerId,
      tripId,
      seats,
      options,
    );
  }

  createReservation(
    passengerId: string,
    tripId: string,
    seats = 1,
    options?: CreateReservationOptions,
  ): Promise<Reservation> {
    return this.creationService.createReservation(
      passengerId,
      tripId,
      seats,
      options,
    );
  }

  acceptReservation(reservationId: string, driverId: string): Promise<Reservation> {
    return this.transitionService.acceptReservation(reservationId, driverId);
  }

  rejectReservation(reservationId: string, driverId: string): Promise<Reservation> {
    return this.transitionService.rejectReservation(reservationId, driverId);
  }

  cancelReservation(reservationId: string, userId: string): Promise<Reservation> {
    return this.cancelService.cancelReservation(reservationId, userId);
  }

  expireAcceptedReservations(
    now = new Date(),
  ): Promise<{ count: number; reservationIds: string[] }> {
    return this.expirationService.expireAcceptedReservations(now);
  }
}

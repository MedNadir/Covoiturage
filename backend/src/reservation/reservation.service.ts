import { Injectable } from '@nestjs/common';
import { Reservation } from '@prisma/client';
import { ReservationCommandService } from './reservation-command.service';
import { ReservationQueryService } from './reservation-query.service';
import { ReservationWorkflowService } from './reservation-workflow.service';
import type {
  CreateReservationOptions,
  DriverReservationWithPassengerTripAndPayment,
  PassengerPayableReservation,
  PassengerReservationWithTripAndPayment,
  ReservationWithPassengerAndTrip,
  ReservationWorkflowResponse,
} from './reservation.types';

@Injectable()
export class ReservationService {
  constructor(
    private readonly commandService: ReservationCommandService,
    private readonly queryService: ReservationQueryService,
    private readonly workflowService: ReservationWorkflowService,
  ) {}

  getRemainingSeats(tripId: string): Promise<number> {
    return this.queryService.getRemainingSeats(tripId);
  }

  getReservationForPassenger(
    reservationId: string,
    passengerId: string,
  ): Promise<{ id: string; status: Reservation['status']; expiresAt: string | null }> {
    return this.queryService.getReservationForPassenger(reservationId, passengerId);
  }

  getReservationWorkflowForTrip(
    passengerId: string,
    tripId: string,
  ): Promise<ReservationWorkflowResponse> {
    return this.workflowService.getReservationWorkflowForTrip(passengerId, tripId);
  }

  getReservationWorkflowById(
    passengerId: string,
    reservationId: string,
  ): Promise<ReservationWorkflowResponse> {
    return this.workflowService.getReservationWorkflowById(passengerId, reservationId);
  }

  createOrReuseReservationWorkflow(
    passengerId: string,
    tripId: string,
    seats = 1,
    options?: CreateReservationOptions,
  ): Promise<ReservationWorkflowResponse> {
    return this.commandService.createOrReuseReservationWorkflow(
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
    return this.commandService.createReservation(
      passengerId,
      tripId,
      seats,
      options,
    );
  }

  acceptReservation(reservationId: string, driverId: string): Promise<Reservation> {
    return this.commandService.acceptReservation(reservationId, driverId);
  }

  rejectReservation(reservationId: string, driverId: string): Promise<Reservation> {
    return this.commandService.rejectReservation(reservationId, driverId);
  }

  listPendingForDriver(
    driverId: string,
  ): Promise<ReservationWithPassengerAndTrip[]> {
    return this.queryService.listPendingForDriver(driverId);
  }

  listPayableForPassenger(
    passengerId: string,
  ): Promise<PassengerPayableReservation[]> {
    return this.queryService.listPayableForPassenger(passengerId);
  }

  listForPassenger(
    passengerId: string,
  ): Promise<PassengerReservationWithTripAndPayment[]> {
    return this.queryService.listForPassenger(passengerId);
  }

  listForDriver(
    driverId: string,
  ): Promise<DriverReservationWithPassengerTripAndPayment[]> {
    return this.queryService.listForDriver(driverId);
  }

  cancelReservation(reservationId: string, userId: string): Promise<Reservation> {
    return this.commandService.cancelReservation(reservationId, userId);
  }

  expireAcceptedReservations(
    now = new Date(),
  ): Promise<{ count: number; reservationIds: string[] }> {
    return this.commandService.expireAcceptedReservations(now);
  }
}

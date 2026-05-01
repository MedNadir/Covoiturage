import {
  ConflictException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Payment,
  PaymentStatus,
  Prisma,
  ReservationStatus,
  SeatHoldStatus,
} from '@prisma/client';
import { AppErrorCode } from '../../common/errors/app-error-codes';
import { AppException } from '../../common/errors/app-exception';
import { AppLoggerService } from '../../core/logger/app-logger.service';
import { PrismaService } from '../../prisma/prisma.service';
import { PaymentEventBus } from '../events/payment-event-bus.service';
import { TripUpdatedEvent } from '../events/payment.events';
import { SeatHoldService } from '../seat-hold.service';
import { SeatCapacityService } from './seat-capacity.service';
import { TripInventoryService } from './trip-inventory.service';

const ACCEPTED_PAYMENT_PENDING_STATUS =
  'ACCEPTED_PAYMENT_PENDING' as ReservationStatus;
const ACCEPTED_PAYMENT_PENDING_STATUSES: ReservationStatus[] = [
  ACCEPTED_PAYMENT_PENDING_STATUS,
];
const TX_MAX_RETRY = 3;

type ReservationSnapshot = {
  id: string;
  status: ReservationStatus;
  expiresAt: Date | null;
  seatsReserved: number;
  tripId: string;
};

type TripSnapshot = { departureTime: Date };

type PaymentHoldSnapshot = {
  id: string;
  tripId: string;
  status: SeatHoldStatus;
  expiresAt: Date;
} | null;

type BaseFinalizationContext = {
  now: Date;
  payment: Payment;
  reservation: ReservationSnapshot;
  trip: TripSnapshot;
};

type FinalizationContext = BaseFinalizationContext & {
  paymentHold: PaymentHoldSnapshot;
};

export type FinalizationResult =
  | {
      kind: 'confirmed';
      reservationId: string;
      status: ReservationStatus;
      tripUpdate?: TripUpdatedEvent;
    }
  | {
      kind: 'already_confirmed';
      reservationId: string;
      status: ReservationStatus;
    }
  | { kind: 'invalid_reservation'; reservationId: string; reason: string }
  | { kind: 'not_succeeded'; reason: string };

@Injectable()
export class PaymentOrchestratorService {
  private readonly reservationRules = new ReservationFinalizationRulesService();
  private readonly seatHoldRules = new SeatHoldValidationService();

  constructor(
    private readonly prisma: PrismaService,
    private readonly logger: AppLoggerService,
    private readonly capacity: SeatCapacityService,
    private readonly seatHolds: SeatHoldService,
    private readonly tripInventory: TripInventoryService,
    private readonly eventBus: PaymentEventBus,
  ) {}

  async finalizeSucceededPayment(
    paymentId: string,
    opts?: { emitRealtime?: boolean; tx?: Prisma.TransactionClient },
  ): Promise<FinalizationResult> {
    const db = opts?.tx ?? this.prisma;
    const payment = await this.loadPaymentOrThrow(db, paymentId);

    if (payment.status === PaymentStatus.refunded) {
      return { kind: 'not_succeeded', reason: 'payment_refunded' };
    }
    this.assertSucceededPaymentOrThrow(payment);

    if (!payment.reservationId) {
      return this.reservationRules.missingReservationLinkResult();
    }

    await this.assertLinkedReservationInvariant(db, payment);

    const outcome = await this.runFinalizationTx(payment, Boolean(opts?.emitRealtime));
    this.emitPaymentConfirmedIfNeeded(payment, outcome);
    return outcome;
  }

  private async loadPaymentOrThrow(
    db: Prisma.TransactionClient | PrismaService,
    paymentId: string,
  ): Promise<Payment> {
    const payment = await db.payment.findUnique({ where: { id: paymentId } });
    if (!payment) {
      throw new NotFoundException('Paiement introuvable');
    }
    return payment;
  }

  private assertSucceededPaymentOrThrow(payment: Payment): void {
    if (payment.status === PaymentStatus.succeeded) return;
    throw new AppException(
      AppErrorCode.PAYMENT_CONFIRMATION_PENDING,
      'Le paiement n est pas confirme par Stripe',
      HttpStatus.CONFLICT,
    );
  }

  private async assertLinkedReservationInvariant(
    db: Prisma.TransactionClient | PrismaService,
    payment: Payment,
  ): Promise<void> {
    if (!payment.reservationId) return;

    const linkedReservation = await db.reservation.findUnique({
      where: { id: payment.reservationId },
      select: { id: true, payment: { select: { id: true } } },
    });

    if (!linkedReservation) {
      throw new NotFoundException('Reservation liee au paiement introuvable');
    }
    if (linkedReservation.payment && linkedReservation.payment.id !== payment.id) {
      throw new ConflictException(
        'Invariant violation: reservation deja associee a un autre paiement',
      );
    }
  }

  private async runFinalizationTx(
    payment: Payment,
    emitRealtime: boolean,
  ): Promise<FinalizationResult> {
    const outcome = await this.executeFinalizationWithRetry(payment);
    this.emitPostCommitEvents(payment, outcome, emitRealtime);
    return outcome;
  }

  private async executeFinalizationWithRetry(
    payment: Payment,
  ): Promise<FinalizationResult> {
    for (let attempt = 1; attempt <= TX_MAX_RETRY; attempt += 1) {
      try {
        return await this.prisma.$transaction(
          async (tx) => this.finalizeCore(tx, payment),
          { isolationLevel: 'Serializable' },
        );
      } catch (error) {
        if (this.isPrismaError(error, 'P2034') && attempt < TX_MAX_RETRY) {
          this.logSerializationRetry(payment.id, attempt);
          continue;
        }
        if (this.isPrismaError(error, 'P2034')) {
          throw new ConflictException('Conflit concurrent, veuillez reessayer');
        }
        throw error;
      }
    }

    throw new ConflictException(
      'Impossible de finaliser le paiement apres plusieurs tentatives',
    );
  }

  private logSerializationRetry(paymentId: string, attempt: number): void {
    this.logger.logHttp({
      event: 'payment_orchestrator_retry',
      paymentId,
      attempt,
      reason: 'serialization_conflict',
    });
  }

  private emitPostCommitEvents(
    payment: Payment,
    outcome: FinalizationResult,
    emitRealtime: boolean,
  ): void {
    if (outcome.kind !== 'confirmed') return;
    if (outcome.tripUpdate) {
      this.eventBus.emitTripUpdated(outcome.tripUpdate);
    }
    this.eventBus.emitReservationConfirmed({
      reservationId: outcome.reservationId,
      tripId: payment.tripId,
      passengerId: payment.payerId,
      driverId: '',
      seatsReserved: payment.seats,
      previousStatus: ACCEPTED_PAYMENT_PENDING_STATUS,
      emitRealtime,
    });
  }

  private emitPaymentConfirmedIfNeeded(
    payment: Payment,
    outcome: FinalizationResult,
  ): void {
    if (outcome.kind !== 'confirmed') return;
    this.eventBus.emitPaymentConfirmed({
      paymentId: payment.id,
      paymentIntentId: payment.paymentIntentId,
      reservationId: outcome.reservationId,
      tripId: payment.tripId,
      payerId: payment.payerId,
      amount: payment.amount,
      currency: payment.currency,
    });
  }

  private async finalizeCore(
    tx: Prisma.TransactionClient,
    payment: Payment,
  ): Promise<FinalizationResult> {
    if (!payment.reservationId) {
      return this.reservationRules.missingReservationLinkResult();
    }

    const baseContext = await this.buildBaseContext(tx, payment);
    const departed = await this.expireIfTripDeparted(tx, baseContext);
    if (departed) return departed;

    const context = await this.attachPaymentHold(tx, baseContext);
    const earlyOutcome = await this.resolveEarlyOutcome(tx, context);
    if (earlyOutcome) return earlyOutcome;

    const capacityOutcome = await this.expireIfNotEnoughSeats(tx, context);
    if (capacityOutcome) return capacityOutcome;

    return this.confirmAndFinalize(tx, context);
  }

  private async buildBaseContext(
    tx: Prisma.TransactionClient,
    payment: Payment,
  ): Promise<BaseFinalizationContext> {
    const now = new Date();
    const reservation = await this.loadReservationOrThrow(tx, payment.reservationId!);
    await this.capacity.lockTripTx(tx, reservation.tripId);
    await this.seatHolds.expireStaleHoldsTx(tx, reservation.tripId, now);
    const trip = await this.loadTripOrThrow(tx, reservation.tripId);
    return { now, payment, reservation, trip };
  }

  private async loadReservationOrThrow(
    tx: Prisma.TransactionClient,
    reservationId: string,
  ): Promise<ReservationSnapshot> {
    const reservation = await tx.reservation.findUnique({
      where: { id: reservationId },
      select: {
        id: true,
        status: true,
        expiresAt: true,
        seatsReserved: true,
        tripId: true,
      },
    });
    if (!reservation) {
      throw new NotFoundException('Reservation liee au paiement introuvable');
    }
    return reservation;
  }

  private async loadTripOrThrow(
    tx: Prisma.TransactionClient,
    tripId: string,
  ): Promise<TripSnapshot> {
    const trip = await tx.trip.findUnique({
      where: { id: tripId },
      select: { departureTime: true },
    });
    if (!trip) {
      throw new NotFoundException('Trajet introuvable');
    }
    return trip;
  }

  private async expireIfTripDeparted(
    tx: Prisma.TransactionClient,
    context: BaseFinalizationContext,
  ): Promise<FinalizationResult | null> {
    const departed = context.trip.departureTime.getTime() <= context.now.getTime();
    if (!departed) return null;

    await this.expireAcceptedReservation(tx, context.reservation.id);
    return {
      kind: 'invalid_reservation',
      reservationId: context.reservation.id,
      reason: 'trip_departed',
    };
  }

  private async attachPaymentHold(
    tx: Prisma.TransactionClient,
    context: BaseFinalizationContext,
  ): Promise<FinalizationContext> {
    const paymentHold = await tx.seatHold.findUnique({
      where: { paymentIntentId: context.payment.paymentIntentId },
      select: { id: true, tripId: true, status: true, expiresAt: true },
    });
    return { ...context, paymentHold };
  }

  private async resolveEarlyOutcome(
    tx: Prisma.TransactionClient,
    context: FinalizationContext,
  ): Promise<FinalizationResult | null> {
    this.seatHoldRules.assertTripInvariant(
      context.paymentHold,
      context.reservation.tripId,
    );

    const alreadyConfirmed = await this.handleAlreadyConfirmedReservation(tx, context);
    if (alreadyConfirmed) return alreadyConfirmed;

    const invalidHold = this.resolveInvalidSeatHold(context);
    if (invalidHold) return invalidHold;

    const expired = await this.expireIfReservationExpired(tx, context);
    if (expired) return expired;

    return this.resolveInvalidReservationStatus(context.reservation);
  }

  private async handleAlreadyConfirmedReservation(
    tx: Prisma.TransactionClient,
    context: FinalizationContext,
  ): Promise<FinalizationResult | null> {
    if (context.reservation.status !== ReservationStatus.CONFIRMED) {
      return null;
    }
    await this.convertHoldIfStillActive(
      tx,
      context.payment.paymentIntentId,
      context.now,
    );
    return {
      kind: 'already_confirmed',
      reservationId: context.reservation.id,
      status: ReservationStatus.CONFIRMED,
    };
  }

  private resolveInvalidSeatHold(
    context: FinalizationContext,
  ): FinalizationResult | null {
    if (this.seatHoldRules.isValidActiveHold(context.paymentHold, context.now)) {
      return null;
    }

    this.logger.logHttp({
      event: 'payment_orchestrator_invalid_seat_hold',
      paymentId: context.payment.id,
      paymentIntentId: context.payment.paymentIntentId,
      reservationId: context.reservation.id,
      holdStatus: context.paymentHold?.status ?? null,
      holdExpiresAt: context.paymentHold?.expiresAt?.toISOString() ?? null,
    });

    return {
      kind: 'invalid_reservation',
      reservationId: context.reservation.id,
      reason: this.seatHoldRules.invalidReason(context.paymentHold),
    };
  }

  private async expireIfReservationExpired(
    tx: Prisma.TransactionClient,
    context: FinalizationContext,
  ): Promise<FinalizationResult | null> {
    const expiresAt = context.reservation.expiresAt;
    if (!expiresAt || expiresAt.getTime() > context.now.getTime()) {
      return null;
    }

    await this.expireAcceptedReservationByTimeout(
      tx,
      context.reservation.id,
      context.now,
    );
    return {
      kind: 'invalid_reservation',
      reservationId: context.reservation.id,
      reason: 'reservation_expired',
    };
  }

  private resolveInvalidReservationStatus(
    reservation: ReservationSnapshot,
  ): FinalizationResult | null {
    const terminal = this.reservationRules.terminalStatusResult(reservation);
    if (terminal) return terminal;
    return this.reservationRules.notPayableStatusResult(reservation);
  }

  private async expireIfNotEnoughSeats(
    tx: Prisma.TransactionClient,
    context: FinalizationContext,
  ): Promise<FinalizationResult | null> {
    const report = await this.capacity.computeCapacityTx(
      tx,
      context.reservation.tripId,
      context.now,
      { excludeHoldId: context.paymentHold?.id },
    );

    if (context.reservation.seatsReserved <= report.remainingSeats) {
      return null;
    }

    await this.expireAcceptedReservation(tx, context.reservation.id);
    return {
      kind: 'invalid_reservation',
      reservationId: context.reservation.id,
      reason: 'not_enough_seats',
    };
  }

  private async confirmAndFinalize(
    tx: Prisma.TransactionClient,
    context: FinalizationContext,
  ): Promise<FinalizationResult> {
    const updated = await tx.reservation.updateMany({
      where: {
        id: context.reservation.id,
        status: { in: ACCEPTED_PAYMENT_PENDING_STATUSES },
      },
      data: { status: ReservationStatus.CONFIRMED, expiresAt: null },
    });

    if (updated.count !== 1) {
      return this.resolveConcurrentConfirmation(tx, context);
    }

    return this.finalizeConfirmedReservation(tx, context);
  }

  private async resolveConcurrentConfirmation(
    tx: Prisma.TransactionClient,
    context: FinalizationContext,
  ): Promise<FinalizationResult> {
    const reloaded = await tx.reservation.findUnique({
      where: { id: context.reservation.id },
      select: { status: true },
    });

    if (!reloaded) {
      throw new NotFoundException('Reservation liee au paiement introuvable');
    }
    if (reloaded.status !== ReservationStatus.CONFIRMED) {
      throw new AppException(
        AppErrorCode.RESERVATION_NOT_PAYABLE,
        `Statut de reservation invalide pour confirmation apres paiement: ${reloaded.status}`,
        HttpStatus.CONFLICT,
      );
    }

    await this.convertHoldIfStillActive(
      tx,
      context.payment.paymentIntentId,
      context.now,
    );
    return {
      kind: 'already_confirmed',
      reservationId: context.reservation.id,
      status: ReservationStatus.CONFIRMED,
    };
  }

  private async finalizeConfirmedReservation(
    tx: Prisma.TransactionClient,
    context: FinalizationContext,
  ): Promise<FinalizationResult> {
    await this.seatHolds.convertHoldForPaymentIntentTx(
      tx,
      context.payment.paymentIntentId,
      context.now,
    );
    await this.seatHolds.assertNoLingeringActiveHoldsTx(
      tx,
      context.payment.paymentIntentId,
    );

    const tripUpdate = await this.tripInventory.syncFromConfirmedReservationsTx(
      tx,
      context.reservation.tripId,
    );

    this.logger.logHttp({
      event: 'reservation_confirmed_by_orchestrator',
      reservationId: context.reservation.id,
      paymentId: context.payment.id,
      paymentIntentId: context.payment.paymentIntentId,
      tripId: context.reservation.tripId,
    });

    return {
      kind: 'confirmed',
      reservationId: context.reservation.id,
      status: ReservationStatus.CONFIRMED,
      ...(tripUpdate ? { tripUpdate } : {}),
    };
  }

  private async expireAcceptedReservation(
    tx: Prisma.TransactionClient,
    reservationId: string,
  ): Promise<void> {
    await tx.reservation.updateMany({
      where: {
        id: reservationId,
        status: { in: ACCEPTED_PAYMENT_PENDING_STATUSES },
      },
      data: { status: ReservationStatus.EXPIRED, expiresAt: null },
    });
  }

  private async expireAcceptedReservationByTimeout(
    tx: Prisma.TransactionClient,
    reservationId: string,
    now: Date,
  ): Promise<void> {
    await tx.reservation.updateMany({
      where: {
        id: reservationId,
        status: { in: ACCEPTED_PAYMENT_PENDING_STATUSES },
        expiresAt: { lte: now },
      },
      data: { status: ReservationStatus.EXPIRED, expiresAt: null },
    });
  }

  private async convertHoldIfStillActive(
    tx: Prisma.TransactionClient,
    paymentIntentId: string,
    now: Date,
  ): Promise<void> {
    const hold = await tx.seatHold.findUnique({
      where: { paymentIntentId },
      select: { status: true },
    });
    if (!hold) return;
    if (hold.status === SeatHoldStatus.converted) return;
    if (hold.status === SeatHoldStatus.active) {
      await this.seatHolds.convertHoldForPaymentIntentTx(
        tx,
        paymentIntentId,
        now,
      );
    }
  }

  private isPrismaError(error: unknown, code: string): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: string }).code === code
    );
  }
}

class ReservationFinalizationRulesService {
  missingReservationLinkResult(): FinalizationResult {
    return {
      kind: 'invalid_reservation',
      reservationId: '',
      reason: 'missing_reservation_link',
    };
  }

  terminalStatusResult(
    reservation: ReservationSnapshot,
  ): FinalizationResult | null {
    const status = reservation.status;
    if (!this.isTerminal(status)) return null;
    return {
      kind: 'invalid_reservation',
      reservationId: reservation.id,
      reason: `reservation_${status.toLowerCase()}`,
    };
  }

  notPayableStatusResult(
    reservation: ReservationSnapshot,
  ): FinalizationResult | null {
    if (ACCEPTED_PAYMENT_PENDING_STATUSES.includes(reservation.status)) {
      return null;
    }
    return {
      kind: 'invalid_reservation',
      reservationId: reservation.id,
      reason: `reservation_not_payable_${reservation.status.toLowerCase()}`,
    };
  }

  private isTerminal(status: ReservationStatus): boolean {
    return (
      status === ReservationStatus.EXPIRED ||
      status === ReservationStatus.CANCELLED ||
      status === ReservationStatus.REJECTED
    );
  }
}

class SeatHoldValidationService {
  assertTripInvariant(
    paymentHold: PaymentHoldSnapshot,
    reservationTripId: string,
  ): void {
    if (paymentHold && paymentHold.tripId !== reservationTripId) {
      throw new ConflictException(
        'Invariant violation: hold lie a un autre trajet',
      );
    }
  }

  isValidActiveHold(paymentHold: PaymentHoldSnapshot, now: Date): boolean {
    return (
      paymentHold?.status === SeatHoldStatus.active &&
      paymentHold.expiresAt.getTime() > now.getTime()
    );
  }

  invalidReason(paymentHold: PaymentHoldSnapshot): string {
    return paymentHold ? 'seat_hold_not_active_or_expired' : 'seat_hold_missing';
  }
}

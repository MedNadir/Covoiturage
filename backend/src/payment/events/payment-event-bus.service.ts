import { Injectable } from '@nestjs/common';
import { EventEmitter } from 'events';
import { AppLoggerService } from '../../core/logger/app-logger.service';
import {
  PAYMENT_EVENTS,
  PaymentConfirmedEvent,
  PaymentFailedEvent,
  ReservationConfirmedEvent,
  TripUpdatedEvent,
} from './payment.events';

type EventPayload =
  | { type: typeof PAYMENT_EVENTS.PaymentConfirmed; payload: PaymentConfirmedEvent }
  | { type: typeof PAYMENT_EVENTS.ReservationConfirmed; payload: ReservationConfirmedEvent }
  | { type: typeof PAYMENT_EVENTS.TripUpdated; payload: TripUpdatedEvent }
  | { type: typeof PAYMENT_EVENTS.PaymentFailed; payload: PaymentFailedEvent };

@Injectable()
export class PaymentEventBus {
  private readonly emitter = new EventEmitter();

  constructor(private readonly logger: AppLoggerService) {
    this.emitter.setMaxListeners(32);
  }

  emitPaymentConfirmed(payload: PaymentConfirmedEvent): void {
    this.safeEmit(PAYMENT_EVENTS.PaymentConfirmed, payload);
  }

  emitReservationConfirmed(payload: ReservationConfirmedEvent): void {
    this.safeEmit(PAYMENT_EVENTS.ReservationConfirmed, payload);
  }

  emitTripUpdated(payload: TripUpdatedEvent): void {
    this.safeEmit(PAYMENT_EVENTS.TripUpdated, payload);
  }

  emitPaymentFailed(payload: PaymentFailedEvent): void {
    this.safeEmit(PAYMENT_EVENTS.PaymentFailed, payload);
  }

  on<E extends EventPayload>(
    event: E['type'],
    handler: (payload: E['payload']) => void | Promise<void>,
  ): void {
    this.emitter.on(event, (payload) => {
      Promise.resolve()
        .then(() => handler(payload as E['payload']))
        .catch((err) =>
          this.logger.warn(
            `payment_event_handler_failed:${event}:${(err as Error).message}`,
          ),
        );
    });
  }

  private safeEmit(type: string, payload: unknown): void {
    try {
      this.emitter.emit(type, payload);
    } catch (err) {
      this.logger.warn(
        `payment_event_emit_failed:${type}:${(err as Error).message}`,
      );
    }
  }
}

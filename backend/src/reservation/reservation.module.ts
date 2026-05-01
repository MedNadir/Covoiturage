import { forwardRef, Module } from '@nestjs/common';
import { IdempotencyModule } from '../idempotency/idempotency.module';
import { PaymentModule } from '../payment/payment.module';
import { PrismaModule } from '../prisma/prisma.module';
import { TripModule } from '../trip/trip.module';
import { UsersModule } from '../users/users.module';
import { AppLoggerModule } from '../core/logger/logger.module';
import { ReservationCommandService } from './reservation-command.service';
import { ReservationCreationService } from './reservation-creation.service';
import { ReservationCreateTransactionService } from './reservation-create-transaction.service';
import { ReservationTransitionService } from './reservation-transition.service';
import { ReservationCancelService } from './reservation-cancel.service';
import { ReservationExpirationService } from './reservation-expiration.service';
import { ReservationPaymentBridgeService } from './reservation-payment-bridge.service';
import { ReservationController } from './reservation.controller';
import { ReservationNotificationService } from './reservation-notification.service';
import { ReservationQueryService } from './reservation-query.service';
import { ReservationReadModelService } from './reservation-read-model.service';
import { ReservationSeatService } from './reservation-seat.service';
import { ReservationService } from './reservation.service';
import { ReservationValidationService } from './reservation-validation.service';
import { ReservationWorkflowService } from './reservation-workflow.service';

@Module({
  imports: [
    AppLoggerModule,
    PrismaModule,
    TripModule,
    IdempotencyModule,
    UsersModule,
    forwardRef(() => PaymentModule),
  ],
  controllers: [ReservationController],
  providers: [
    ReservationService,
    ReservationCommandService,
    ReservationCreationService,
    ReservationCreateTransactionService,
    ReservationTransitionService,
    ReservationCancelService,
    ReservationExpirationService,
    ReservationPaymentBridgeService,
    ReservationQueryService,
    ReservationWorkflowService,
    ReservationReadModelService,
    ReservationSeatService,
    ReservationValidationService,
    ReservationNotificationService,
  ],
  exports: [ReservationService],
})
export class ReservationModule {}

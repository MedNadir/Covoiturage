import { forwardRef, Module } from '@nestjs/common';
import { PaymentController } from './payment.controller';
import { PaymentService } from './payment.service';
import { PaymentWebhookService } from './payment-webhook.service';
import { PrismaModule } from '../prisma/prisma.module';
import { AppLoggerModule } from '../core/logger/logger.module';
import { IdempotencyModule } from '../idempotency/idempotency.module';
import { UsersModule } from '../users/users.module';
import { PaymentRecoveryModule } from '../payment-recovery/payment-recovery.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { PaymentReconciliationService } from './payment-reconciliation.service';
import { PaymentLockService } from './payment-lock.service';
import { PaymentNotificationService } from './payment-notification.service';
import { PaymentIntentService } from './payment-intent.service';
import { PaymentReadService } from './payment-read.service';
import { PaymentConfirmationService } from './payment-confirmation.service';
import { SeatHoldService } from './seat-hold.service';

import { SeatCapacityService } from './services/seat-capacity.service';
import { TripInventoryService } from './services/trip-inventory.service';
import { PaymentOrchestratorService } from './services/payment-orchestrator.service';
import { PaymentStripeClientService } from './services/payment-stripe-client.service';
import { PaymentIntentCreationService } from './services/payment-intent-creation.service';
import { PaymentIntentSyncService } from './services/payment-intent-sync.service';
import { PaymentIntentReconciliationService } from './services/payment-intent-reconciliation.service';
import { PaymentIntentInputService } from './services/payment-intent-input.service';
import { PaymentIntentPersistenceService } from './services/payment-intent-persistence.service';
import { PaymentConfirmReadService } from './services/payment-confirm-read.service';
import { PaymentFinalizationService } from './services/payment-finalization.service';
import { PaymentRefundService } from './services/payment-refund.service';

import { PaymentEventBus } from './events/payment-event-bus.service';

import { WebhookStrategyRegistry } from './webhook/webhook-strategy.registry';
import { PaymentStatusSyncService } from './webhook/payment-status-sync.service';
import { PaymentIntentCreatedStrategy } from './webhook/strategies/payment-intent-created.strategy';
import { PaymentIntentSucceededStrategy } from './webhook/strategies/payment-intent-succeeded.strategy';
import {
  PaymentIntentCanceledStrategy,
  PaymentIntentFailedStrategy,
} from './webhook/strategies/payment-intent-failed.strategy';
import { ChargeSucceededStrategy } from './webhook/strategies/charge-succeeded.strategy';
import { WebhookAlertingService } from './webhook/webhook-alerting.service';

@Module({
  imports: [
    PrismaModule,
    AppLoggerModule,
    IdempotencyModule,
    UsersModule,
    RealtimeModule,
    forwardRef(() => PaymentRecoveryModule),
  ],
  controllers: [PaymentController],
  providers: [
    // Domaine paiement existant
    PaymentService,
    PaymentIntentService,
    PaymentReadService,
    PaymentConfirmationService,
    PaymentLockService,
    PaymentNotificationService,
    PaymentWebhookService,
    PaymentReconciliationService,
    SeatHoldService,

    // Bus d'événements (Observer pattern, zero-dep)
    PaymentEventBus,

    // Services extraits (séparation responsabilités)
    SeatCapacityService,
    TripInventoryService,
    PaymentOrchestratorService,
    PaymentStripeClientService,
    PaymentIntentCreationService,
    PaymentIntentInputService,
    PaymentIntentPersistenceService,
    PaymentIntentSyncService,
    PaymentIntentReconciliationService,
    PaymentConfirmReadService,
    PaymentFinalizationService,
    PaymentRefundService,

    // Webhook: strategies + registry (Strategy pattern)
    PaymentStatusSyncService,
    WebhookStrategyRegistry,
    WebhookAlertingService,
    PaymentIntentCreatedStrategy,
    PaymentIntentSucceededStrategy,
    PaymentIntentFailedStrategy,
    PaymentIntentCanceledStrategy,
    ChargeSucceededStrategy,
  ],
  exports: [PaymentService, PaymentEventBus],
})
export class PaymentModule {}

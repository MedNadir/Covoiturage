import { forwardRef, Module } from '@nestjs/common';
import { BullModule, getQueueToken } from '@nestjs/bullmq';
import { AppLoggerModule } from '../core/logger/logger.module';
import { PaymentModule } from '../payment/payment.module';
import { PaymentConfirmationRetryProcessor } from './payment-confirmation-retry.processor';
import { PaymentRecoveryService } from './payment-recovery.service';

const isTestEnv = process.env.NODE_ENV === 'test';
const queueMock = {
  add: async () => undefined,
};

@Module({
  imports: [
    ...(isTestEnv
      ? []
      : [
          BullModule.registerQueue(
            {
              name: 'payment-recovery',
            },
            {
              name: 'payment-confirmation-retry',
            },
          ),
        ]),
    forwardRef(() => PaymentModule),
    AppLoggerModule,
  ],
  providers: [
    ...(isTestEnv
      ? [
          {
            provide: getQueueToken('payment-recovery'),
            useValue: queueMock,
          },
          {
            provide: getQueueToken('payment-confirmation-retry'),
            useValue: queueMock,
          },
        ]
      : [PaymentConfirmationRetryProcessor]),
    PaymentRecoveryService,
  ],
  exports: [PaymentRecoveryService],
})
export class PaymentRecoveryModule {}

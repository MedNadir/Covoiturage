import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

const WEBHOOK_LOCK_NAMESPACE = 901_731;

@Injectable()
export class PaymentLockService {
  constructor(private readonly prisma: PrismaService) {}

  async withPaymentIntentProcessingLock<T>(
    paymentIntentId: string,
    run: () => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        SELECT pg_advisory_xact_lock(
          (${WEBHOOK_LOCK_NAMESPACE}::bigint << 32) | hashtext(${paymentIntentId})::bigint
        )
      `;

      return run();
    });
  }
}

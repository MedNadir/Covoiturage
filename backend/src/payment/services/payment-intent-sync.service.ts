import { Injectable, NotFoundException } from '@nestjs/common';
import { PaymentStatus } from '@prisma/client';
import Stripe from 'stripe';
import { PrismaService } from '../../prisma/prisma.service';
import { PaymentStatusSyncService } from '../webhook/payment-status-sync.service';
import { PaymentStripeClientService } from './payment-stripe-client.service';

@Injectable()
export class PaymentIntentSyncService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly statusSync: PaymentStatusSyncService,
    private readonly stripeClient: PaymentStripeClientService,
  ) {}

  async syncPaymentWithStripeSnapshot(
    paymentId: string,
    paymentIntentId: string,
    stripeSnapshot?: Stripe.PaymentIntent,
  ): Promise<void> {
    const intent =
      stripeSnapshot ??
      (await this.stripeClient.retrievePaymentIntent(paymentIntentId, {
        paymentId,
      }));

    const current = await this.prisma.payment.findUnique({
      where: { id: paymentId },
    });

    if (!current) {
      throw new NotFoundException('Paiement introuvable');
    }

    if (current.status === PaymentStatus.refunded) {
      return;
    }

    await this.statusSync.syncFromIntent(current, intent, {
      eventCreated: Math.floor(Date.now() / 1000),
      eventType: 'api.passive_sync',
    });
  }
}

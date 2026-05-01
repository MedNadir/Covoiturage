import { Injectable, NotFoundException } from '@nestjs/common';
import { PaymentStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PaymentService } from '../payment/payment.service';
import { resolveAdminPagination } from './admin-pagination.util';
import { AdminAuditLogService } from './admin-audit-log.service';
import { AdminPaginationDto } from './dto/admin-pagination.dto';

@Injectable()
export class AdminPaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly paymentService: PaymentService,
    private readonly auditLog: AdminAuditLogService,
  ) {}

  async listPayments(status?: PaymentStatus, pagination?: AdminPaginationDto) {
    const page = resolveAdminPagination(pagination);

    return this.prisma.payment.findMany({
      where: status ? { status } : undefined,
      select: {
        id: true,
        status: true,
        amount: true,
        currency: true,
        paymentIntentId: true,
        reservationId: true,
        tripId: true,
        createdAt: true,
        updatedAt: true,
        payer: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      skip: page.skip,
      take: page.take,
    });
  }

  async getPaymentById(paymentId: string) {
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      select: {
        id: true,
        status: true,
        method: true,
        amount: true,
        currency: true,
        paymentIntentId: true,
        reservationId: true,
        tripId: true,
        failureReason: true,
        refundId: true,
        refundReason: true,
        refundedAt: true,
        createdAt: true,
        updatedAt: true,
        payer: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
        reservation: {
          select: {
            id: true,
            status: true,
            seatsReserved: true,
          },
        },
        trip: {
          select: {
            id: true,
            status: true,
            departureLabel: true,
            destinationLabel: true,
            departureTime: true,
          },
        },
      },
    });

    if (!payment) {
      throw new NotFoundException('Paiement introuvable');
    }

    return payment;
  }

  async reconcilePayment(actorId: string, paymentId: string) {
    const result = await this.paymentService.retryPaymentConfirmation(paymentId);
    const payment = await this.getPaymentById(paymentId);
    this.auditLog.logReconcilePayment({
      actorId,
      paymentId,
      outcome: result.outcome,
    });

    return {
      result,
      payment,
    };
  }
}

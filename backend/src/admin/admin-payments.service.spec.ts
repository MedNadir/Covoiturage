import { PaymentStatus } from '@prisma/client';
import { AdminPaymentsService } from './admin-payments.service';

describe('AdminPaymentsService', () => {
  function createAuditLogMock() {
    return {
      logReconcilePayment: jest.fn(),
    };
  }

  it('lists payments', async () => {
    const findMany = jest.fn().mockResolvedValue([{ id: 'p1' }]);
    const prisma = { payment: { findMany } } as any;
    const paymentService = {} as any;
    const auditLog = createAuditLogMock();
    const service = new AdminPaymentsService(prisma, paymentService, auditLog as any);

    await expect(service.listPayments()).resolves.toEqual([{ id: 'p1' }]);
  });

  it('reconciles one payment through existing retry path', async () => {
    const findUnique = jest.fn().mockResolvedValue({ id: 'p1' });
    const prisma = { payment: { findUnique } } as any;
    const paymentService = {
      retryPaymentConfirmation: jest.fn().mockResolvedValue({ outcome: 'retried' }),
    } as any;
    const auditLog = createAuditLogMock();

    const service = new AdminPaymentsService(prisma, paymentService, auditLog as any);

    await expect(service.reconcilePayment('admin-1', 'p1')).resolves.toEqual({
      result: { outcome: 'retried' },
      payment: { id: 'p1' },
    });

    expect(paymentService.retryPaymentConfirmation).toHaveBeenCalledWith('p1');
    expect(auditLog.logReconcilePayment).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: 'admin-1',
        paymentId: 'p1',
        outcome: 'retried',
      }),
    );
  });

  it('forwards optional status filter', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const prisma = { payment: { findMany } } as any;
    const paymentService = {} as any;
    const auditLog = createAuditLogMock();
    const service = new AdminPaymentsService(prisma, paymentService, auditLog as any);

    await service.listPayments(PaymentStatus.succeeded);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { status: PaymentStatus.succeeded } }),
    );
  });
});

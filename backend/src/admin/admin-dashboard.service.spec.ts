import { AdminDashboardService } from './admin-dashboard.service';

describe('AdminDashboardService', () => {
  it('returns aggregated dashboard counters', async () => {
    const prisma = {
      user: { count: jest.fn().mockResolvedValue(10) },
      trip: {
        count: jest
          .fn()
          .mockResolvedValueOnce(20)
          .mockResolvedValueOnce(8),
      },
      reservation: {
        count: jest
          .fn()
          .mockResolvedValueOnce(30)
          .mockResolvedValueOnce(5),
      },
      payment: {
        count: jest
          .fn()
          .mockResolvedValueOnce(40)
          .mockResolvedValueOnce(18),
      },
      $transaction: jest.fn(async (ops: Array<Promise<number>>) => Promise.all(ops)),
    } as any;

    const service = new AdminDashboardService(prisma);

    await expect(service.getDashboardStats()).resolves.toEqual({
      totalUsers: 10,
      totalTrips: 20,
      totalReservations: 30,
      totalPayments: 40,
      activeTrips: 8,
      pendingReservations: 5,
      succeededPayments: 18,
    });
  });
});

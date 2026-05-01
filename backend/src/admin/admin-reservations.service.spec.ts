import { AdminReservationsService } from './admin-reservations.service';

describe('AdminReservationsService', () => {
  it('lists reservations', async () => {
    const findMany = jest.fn().mockResolvedValue([{ id: 'r1' }]);
    const prisma = { reservation: { findMany } } as any;
    const service = new AdminReservationsService(prisma);

    await expect(service.listReservations()).resolves.toEqual([{ id: 'r1' }]);
  });

  it('returns reservation detail by id', async () => {
    const findUnique = jest.fn().mockResolvedValue({ id: 'r1' });
    const prisma = { reservation: { findUnique } } as any;
    const service = new AdminReservationsService(prisma);

    await expect(service.getReservationById('r1')).resolves.toEqual({ id: 'r1' });
  });
});

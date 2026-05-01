import { AdminTripsService } from './admin-trips.service';

describe('AdminTripsService', () => {
  it('lists trips', async () => {
    const findMany = jest.fn().mockResolvedValue([{ id: 't1' }]);
    const prisma = { trip: { findMany } } as any;
    const service = new AdminTripsService(prisma);

    await expect(service.listTrips()).resolves.toEqual([{ id: 't1' }]);
  });

  it('returns trip detail by id', async () => {
    const findUnique = jest.fn().mockResolvedValue({ id: 't1' });
    const prisma = { trip: { findUnique } } as any;
    const service = new AdminTripsService(prisma);

    await expect(service.getTripById('t1')).resolves.toEqual({ id: 't1' });
  });
});

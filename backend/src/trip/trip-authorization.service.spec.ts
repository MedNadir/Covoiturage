import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { TripAuthorizationService } from './trip-authorization.service';

describe('TripAuthorizationService', () => {
  const prisma = {
    user: {
      findUnique: jest.fn(),
    },
    trip: {
      findUnique: jest.fn(),
    },
  } as any;

  const service = new TripAuthorizationService(prisma);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('ensureActiveDriver retourne un conducteur actif', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'u1',
      isActive: true,
      isDriverMode: true,
    });

    await expect(service.ensureActiveDriver('u1')).resolves.toEqual({
      id: 'u1',
      isActive: true,
      isDriverMode: true,
    });
  });

  it('ensureActiveDriver reject si utilisateur introuvable', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    await expect(service.ensureActiveDriver('u1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('ensureOwnedTripForActiveDriver reject si non proprietaire', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'u1',
      isActive: true,
      isDriverMode: true,
    });
    prisma.trip.findUnique.mockResolvedValue({
      id: 't1',
      driverId: 'u2',
      status: 'ACTIVE',
    });

    await expect(
      service.ensureOwnedTripForActiveDriver('t1', 'u1'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});

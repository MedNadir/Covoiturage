import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Trip } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

type DriverAuthUser = {
  id: string;
  isActive: boolean;
  isDriverMode: boolean;
};

@Injectable()
export class TripAuthorizationService {
  constructor(private readonly prisma: PrismaService) {}

  async ensureActiveDriver(userId: string): Promise<DriverAuthUser> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, isActive: true, isDriverMode: true },
    });

    if (!user) throw new NotFoundException('Utilisateur introuvable');
    if (!user.isActive) throw new ForbiddenException('Compte inactif');
    if (!user.isDriverMode)
      throw new ForbiddenException('Mode conducteur requis');

    return user;
  }

  assertTripOwner(trip: Pick<Trip, 'driverId'>, userId: string): void {
    if (trip.driverId !== userId) {
      throw new ForbiddenException(
        "Vous n'etes pas le proprietaire de ce trajet",
      );
    }
  }

  assertTripIsActiveForDuplication(trip: Pick<Trip, 'status'>): void {
    if (trip.status !== 'ACTIVE') {
      throw new ForbiddenException(
        'Seuls les trajets actifs peuvent etre dupliques',
      );
    }
  }

  async ensureOwnedTripForActiveDriver(
    tripId: string,
    userId: string,
  ): Promise<Trip> {
    const [trip, user] = await Promise.all([
      this.prisma.trip.findUnique({ where: { id: tripId } }),
      this.ensureActiveDriver(userId),
    ]);

    if (!trip) throw new NotFoundException('Trajet introuvable');
    this.assertTripOwner(trip, user.id);

    return trip;
  }
}

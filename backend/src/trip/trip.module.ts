import { Module } from '@nestjs/common';
import { TripService } from './trip.service';
import { TripMatchingService } from './trip-matching.service';
import { TripAuthorizationService } from './trip-authorization.service';
import { TripRecurringService } from './trip-recurring.service';
import { TripQueryService } from './trip-query.service';
import { TripLifecycleService } from './trip-lifecycle.service';
import { TripController } from './trip.controller';
import { PrismaModule } from '../prisma/prisma.module';
import { GeocodingModule } from '../geocoding/geocoding.module';
import { UsersModule } from '../users/users.module';

@Module({
  imports: [PrismaModule, UsersModule, GeocodingModule],
  providers: [
    TripService,
    TripMatchingService,
    TripAuthorizationService,
    TripRecurringService,
    TripQueryService,
    TripLifecycleService,
  ],
  controllers: [TripController],
  exports: [TripService],
})
export class TripModule {}

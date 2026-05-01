import {
  Controller,
  Get,
  Post,
  Body,
  Query,
  HttpCode,
  HttpStatus,
  Patch,
  Delete,
  Param,
  ParseUUIDPipe,
  ForbiddenException,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { JwtPayload } from '../common/types/jwt-payload.interface';
import { TripService } from './trip.service';
import type { TripMatchResult, TripWithDriver } from './trip.types';
import { CreateTripDto } from './create-trip.dto';
import { UpdateTripDto } from './update-trip.dto';
import { SearchTripsDto } from './trip-search.dto';
import { DuplicateTripDto } from './duplicate-trip.dto';
import { TripDashboardViewDto } from './dtos/trip-dashboard-view.dto';
import { TripToDashboardViewMapper } from './mappers/trip-to-dashboard-view.mapper';

const ONE_MINUTE_MS = 60_000;
const SENSITIVE_TRIP_WRITE_THROTTLE = {
  limit: 30,
  ttl: ONE_MINUTE_MS,
} as const;
const FREQUENT_TRIP_READ_THROTTLE = {
  limit: 1_200,
  ttl: ONE_MINUTE_MS,
} as const;

@Controller('trips')
export class TripController {
  constructor(private readonly tripService: TripService) {}

  /**
   * Vérifie que l'utilisateur courant est le propriétaire du trajet
   * @throws ForbiddenException si l'utilisateur n'est pas le propriétaire
   */
  private async ensureOwnership(tripId: string, userId: string): Promise<void> {
    const trip = await this.tripService.findOne(tripId);
    if (trip.driverId !== userId) {
      throw new ForbiddenException('You can only modify your own trips');
    }
  }

  /** GET /trips — Liste tous les trajets actifs (authentification requise) */
  @Get()
  findAll(
    @Query() query: SearchTripsDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<TripWithDriver[]> {
    return this.tripService.findAll(query, user?.sub);
  }

  @Get('matching')
  findMatches(@Query() query: SearchTripsDto): Promise<TripMatchResult[]> {
    return this.tripService.findMatches(query);
  }

  @Get('dashboard')
  @Throttle({ default: FREQUENT_TRIP_READ_THROTTLE })
  @HttpCode(HttpStatus.OK)
  async getDashboard(
    @Query() query: SearchTripsDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<TripDashboardViewDto[]> {
    const trips = await this.tripService.findAll(query, user?.sub);
    return TripToDashboardViewMapper.mapMany(trips);
  }

  @Get('me')
  @Throttle({ default: FREQUENT_TRIP_READ_THROTTLE })
  @HttpCode(HttpStatus.OK)
  async getMyTrips(
    @CurrentUser() user: JwtPayload,
  ): Promise<TripDashboardViewDto[]> {
    const trips = await this.tripService.findByDriverId(user.sub);
    return TripToDashboardViewMapper.mapMany(trips);
  }

  @Get('me/history')
  @Throttle({ default: FREQUENT_TRIP_READ_THROTTLE })
  @HttpCode(HttpStatus.OK)
  async getMyTripsHistory(
    @CurrentUser() user: JwtPayload,
  ): Promise<TripDashboardViewDto[]> {
    const trips = await this.tripService.findHistoryByDriverId(user.sub);
    return TripToDashboardViewMapper.mapMany(trips);
  }

  /** POST /trips — Crée un trajet (conducteur authentifié et mode conducteur requis) */
  @Post()
  @Throttle({ default: SENSITIVE_TRIP_WRITE_THROTTLE })
  @HttpCode(HttpStatus.CREATED)
  createTrip(
    @Body() dto: CreateTripDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<TripWithDriver | TripWithDriver[]> {
    return this.tripService.createTrip(dto, user.sub);
  }

  /** GET /trips/:id — Retourne un trajet par son identifiant */
  @Get(':id')
  findOne(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
  ): Promise<TripWithDriver> {
    return this.tripService.findOne(id);
  }

  /** DELETE /trips/:id — Supprime un trajet (propriétaire conducteur requis) */
  @Delete(':id')
  @Throttle({ default: SENSITIVE_TRIP_WRITE_THROTTLE })
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteTrip(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @CurrentUser() user: JwtPayload,
  ): Promise<void> {
    await this.ensureOwnership(id, user.sub);
    return this.tripService.deleteTrip(id, user.sub);
  }

  /** PATCH /trips/:id/cancel — Annule un trajet (propriétaire conducteur requis) */
  @Patch(':id/cancel')
  @HttpCode(HttpStatus.OK)
  async cancelTrip(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @CurrentUser() user: JwtPayload,
  ): Promise<TripWithDriver> {
    await this.ensureOwnership(id, user.sub);
    return this.tripService.cancelTrip(id, user.sub);
  }

  /** PATCH /trips/:id — Met à jour un trajet existant (propriétaire conducteur requis) */
  @Patch(':id')
  @Throttle({ default: SENSITIVE_TRIP_WRITE_THROTTLE })
  async updateTrip(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: UpdateTripDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<TripWithDriver> {
    await this.ensureOwnership(id, user.sub);
    return this.tripService.updateTrip(id, dto, user.sub);
  }

  /** POST /trips/:id/duplicate — Clone un trajet existant sur plusieurs dates */
  @Post(':id/duplicate')
  @HttpCode(HttpStatus.CREATED)
  async duplicateTrip(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Body() dto: DuplicateTripDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<TripWithDriver[]> {
    await this.ensureOwnership(id, user.sub);
    return this.tripService.duplicateTrip(id, dto, user.sub);
  }
}

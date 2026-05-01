import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Req,
  ParseUUIDPipe,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AppLoggerService } from '../core/logger/app-logger.service';
import { CreateReservationDto } from './dto/create-reservation.dto';
import { CreateTripReservationDto } from './dto/create-trip-reservation.dto';
import { ReservationService } from './reservation.service';
import type {
  DriverReservationWithPassengerTripAndPayment,
  PassengerPayableReservation,
  PassengerReservationWithTripAndPayment,
  ReservationWithPassengerAndTrip,
  ReservationWorkflowResponse,
} from './reservation.types';

const ONE_MINUTE_MS = 60_000;
const SENSITIVE_RESERVATION_WRITE_THROTTLE = {
  limit: 40,
  ttl: ONE_MINUTE_MS,
} as const;
const FREQUENT_RESERVATION_READ_THROTTLE = {
  limit: 1_200,
  ttl: ONE_MINUTE_MS,
} as const;

@Controller('reservations')
export class ReservationController {
  constructor(
    private readonly reservationService: ReservationService,
    private readonly logger: AppLoggerService,
  ) {}

  @Post()
  @Throttle({ default: SENSITIVE_RESERVATION_WRITE_THROTTLE })
  @HttpCode(HttpStatus.OK)
  createOrReuseForTrip(
    @Body() dto: CreateTripReservationDto,
    @Req() req: { user: { sub: string } },
    @Headers('idempotency-key') idempotencyKey?: string,
  ): Promise<ReservationWorkflowResponse> {
    this.logger.logHttp({
      event: 'reservation_create_or_reuse_requested',
      userId: req.user.sub,
      tripId: dto.tripId,
      seats: dto.seats ?? 1,
      idempotencyKeyPresent: Boolean(idempotencyKey?.trim()),
    });
    return this.reservationService.createOrReuseReservationWorkflow(
      req.user.sub,
      dto.tripId,
      dto.seats ?? 1,
      { idempotencyKey },
    );
  }

  @Post(':tripId')
  @Throttle({ default: SENSITIVE_RESERVATION_WRITE_THROTTLE })
  @HttpCode(HttpStatus.OK)
  create(
    @Param('tripId', new ParseUUIDPipe({ version: '4' })) tripId: string,
    @Body() dto: CreateReservationDto,
    @Req() req: { user: { sub: string } },
    @Headers('idempotency-key') idempotencyKey?: string,
  ): Promise<ReservationWorkflowResponse> {
    this.logger.logHttp({
      event: 'reservation_create_requested',
      userId: req.user.sub,
      tripId,
      seats: dto.seats ?? 1,
      idempotencyKeyPresent: Boolean(idempotencyKey?.trim()),
    });
    return this.reservationService.createOrReuseReservationWorkflow(
      req.user.sub,
      tripId,
      dto.seats ?? 1,
      { idempotencyKey },
    );
  }

  @Get('driver/pending')
  @Throttle({ default: FREQUENT_RESERVATION_READ_THROTTLE })
  @HttpCode(HttpStatus.OK)
  listPendingForDriver(
    @Req() req: { user: { sub: string } },
  ): Promise<ReservationWithPassengerAndTrip[]> {
    return this.reservationService.listPendingForDriver(req.user.sub);
  }

  @Get('driver')
  @HttpCode(HttpStatus.OK)
  listForDriver(
    @Req() req: { user: { sub: string } },
  ): Promise<DriverReservationWithPassengerTripAndPayment[]> {
    return this.reservationService.listForDriver(req.user.sub);
  }

  @Get('me')
  @Throttle({ default: FREQUENT_RESERVATION_READ_THROTTLE })
  @HttpCode(HttpStatus.OK)
  listForPassenger(
    @Req() req: { user: { sub: string } },
  ): Promise<PassengerReservationWithTripAndPayment[]> {
    return this.reservationService.listForPassenger(req.user.sub);
  }

  @Get('me/payable')
  @HttpCode(HttpStatus.OK)
  listPayableForPassenger(
    @Req() req: { user: { sub: string } },
  ): Promise<PassengerPayableReservation[]> {
    return this.reservationService.listPayableForPassenger(req.user.sub);
  }

  @Patch(':id/accept')
  @Throttle({ default: SENSITIVE_RESERVATION_WRITE_THROTTLE })
  @HttpCode(HttpStatus.OK)
  accept(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req: { user: { sub: string } },
  ) {
    this.logger.logHttp({
      event: 'reservation_accept_requested',
      userId: req.user.sub,
      reservationId: id,
    });
    return this.reservationService.acceptReservation(id, req.user.sub);
  }

  @Patch(':id/reject')
  @Throttle({ default: SENSITIVE_RESERVATION_WRITE_THROTTLE })
  @HttpCode(HttpStatus.OK)
  reject(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req: { user: { sub: string } },
  ) {
    this.logger.logHttp({
      event: 'reservation_reject_requested',
      userId: req.user.sub,
      reservationId: id,
    });
    return this.reservationService.rejectReservation(id, req.user.sub);
  }

  @Get(':tripId/seats')
  async getRemainingSeats(
    @Param('tripId', new ParseUUIDPipe({ version: '4' })) tripId: string,
  ) {
    const remainingSeats =
      await this.reservationService.getRemainingSeats(tripId);
    return { remainingSeats };
  }

  @Get(':id')
  @HttpCode(HttpStatus.OK)
  getById(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req: { user: { sub: string } },
  ) {
    return this.reservationService.getReservationForPassenger(id, req.user.sub);
  }

  @Get(':id/workflow')
  @HttpCode(HttpStatus.OK)
  getWorkflowByReservationId(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req: { user: { sub: string } },
  ): Promise<ReservationWorkflowResponse> {
    return this.reservationService.getReservationWorkflowById(req.user.sub, id);
  }

  @Get('trips/:tripId/me')
  @Throttle({ default: FREQUENT_RESERVATION_READ_THROTTLE })
  @HttpCode(HttpStatus.OK)
  getMyReservationForTrip(
    @Param('tripId', new ParseUUIDPipe({ version: '4' })) tripId: string,
    @Req() req: { user: { sub: string } },
  ): Promise<ReservationWorkflowResponse> {
    return this.reservationService.getReservationWorkflowForTrip(
      req.user.sub,
      tripId,
    );
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  cancel(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req: { user: { sub: string } },
  ) {
    this.logger.logHttp({
      event: 'reservation_cancel_requested',
      userId: req.user.sub,
      reservationId: id,
    });
    return this.reservationService.cancelReservation(id, req.user.sub);
  }
}

import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AdminDashboardService } from './admin-dashboard.service';
import { AdminRoleGuard } from './admin-role.guard';
import { AdminUsersService } from './admin-users.service';
import { AdminTripsService } from './admin-trips.service';
import { AdminReservationsService } from './admin-reservations.service';
import { UpdateAdminUserStatusDto } from './dto/update-admin-user-status.dto';
import { UpdateAdminUserRoleDto } from './dto/update-admin-user-role.dto';
import { AdminPaymentsService } from './admin-payments.service';
import { AdminDiagnosticsService } from './admin-diagnostics.service';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { JwtPayload } from '../common/types/jwt-payload.interface';
import { AdminPaginationDto } from './dto/admin-pagination.dto';
import { ListAdminUsersDto } from './dto/list-admin-users.dto';
import { ListAdminPaymentsDto } from './dto/list-admin-payments.dto';

@Controller('admin')
@UseGuards(AdminRoleGuard)
export class AdminController {
  constructor(
    private readonly adminDashboardService: AdminDashboardService,
    private readonly adminUsersService: AdminUsersService,
    private readonly adminTripsService: AdminTripsService,
    private readonly adminReservationsService: AdminReservationsService,
    private readonly adminPaymentsService: AdminPaymentsService,
    private readonly adminDiagnosticsService: AdminDiagnosticsService,
  ) {}

  @Get('dashboard')
  getDashboard() {
    return this.adminDashboardService.getDashboardStats();
  }

  @Get('users')
  listUsers(@Query() query: ListAdminUsersDto) {
    return this.adminUsersService.listUsers(query.q, query);
  }

  @Get('users/:id')
  getUserById(
    @Param('id', new ParseUUIDPipe({ version: '4' })) userId: string,
  ) {
    return this.adminUsersService.getUserById(userId);
  }

  @Patch('users/:id/status')
  updateUserStatus(
    @Param('id', new ParseUUIDPipe({ version: '4' })) userId: string,
    @Body() dto: UpdateAdminUserStatusDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.adminUsersService.updateUserStatus(user.sub, userId, dto.isActive);
  }

  @Patch('users/:id/role')
  updateUserRole(
    @Param('id', new ParseUUIDPipe({ version: '4' })) userId: string,
    @Body() dto: UpdateAdminUserRoleDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.adminUsersService.updateUserRole(user.sub, userId, dto.role);
  }

  @Get('trips')
  listTrips(@Query() pagination: AdminPaginationDto) {
    return this.adminTripsService.listTrips(pagination);
  }

  @Get('trips/:id')
  getTripById(
    @Param('id', new ParseUUIDPipe({ version: '4' })) tripId: string,
  ) {
    return this.adminTripsService.getTripById(tripId);
  }

  @Get('reservations')
  listReservations(@Query() pagination: AdminPaginationDto) {
    return this.adminReservationsService.listReservations(pagination);
  }

  @Get('reservations/:id')
  getReservationById(
    @Param('id', new ParseUUIDPipe({ version: '4' })) reservationId: string,
  ) {
    return this.adminReservationsService.getReservationById(reservationId);
  }

  @Get('payments')
  listPayments(@Query() query: ListAdminPaymentsDto) {
    return this.adminPaymentsService.listPayments(query.status, query);
  }

  @Get('payments/:id')
  getPaymentById(
    @Param('id', new ParseUUIDPipe({ version: '4' })) paymentId: string,
  ) {
    return this.adminPaymentsService.getPaymentById(paymentId);
  }

  @Post('payments/:id/reconcile')
  reconcilePayment(
    @Param('id', new ParseUUIDPipe({ version: '4' })) paymentId: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.adminPaymentsService.reconcilePayment(user.sub, paymentId);
  }

  @Get('diagnostics')
  getDiagnostics(@Query('limit') limit?: string) {
    const parsed = limit ? Number(limit) : undefined;
    return this.adminDiagnosticsService.getDiagnostics(parsed);
  }
}

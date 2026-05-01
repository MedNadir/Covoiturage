import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { PaymentModule } from '../payment/payment.module';
import { AdminController } from './admin.controller';
import { AdminSupportController } from './admin-support.controller';
import { AdminDashboardService } from './admin-dashboard.service';
import { AdminRoleGuard } from './admin-role.guard';
import { AdminUsersService } from './admin-users.service';
import { AdminTripsService } from './admin-trips.service';
import { AdminReservationsService } from './admin-reservations.service';
import { AdminPaymentsService } from './admin-payments.service';
import { AdminDiagnosticsService } from './admin-diagnostics.service';
import { AdminNotificationsService } from './admin-notifications.service';
import { AdminMessagesService } from './admin-messages.service';
import { AdminAuditLogService } from './admin-audit-log.service';

@Module({
  imports: [PrismaModule, PaymentModule],
  controllers: [AdminController, AdminSupportController],
  providers: [
    AdminDashboardService,
    AdminRoleGuard,
    AdminUsersService,
    AdminTripsService,
    AdminReservationsService,
    AdminPaymentsService,
    AdminDiagnosticsService,
    AdminNotificationsService,
    AdminMessagesService,
    AdminAuditLogService,
  ],
})
export class AdminModule {}

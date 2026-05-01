import { Injectable, Logger } from '@nestjs/common';
import { Role } from '@prisma/client';

@Injectable()
export class AdminAuditLogService {
  private readonly logger = new Logger(AdminAuditLogService.name);

  logUpdateUserRole(params: {
    actorId: string;
    targetUserId: string;
    previousRole: Role;
    nextRole: Role;
  }): void {
    this.logger.warn(
      JSON.stringify({
        action: 'updateUserRole',
        actorId: params.actorId,
        targetUserId: params.targetUserId,
        previousRole: params.previousRole,
        nextRole: params.nextRole,
        happenedAt: new Date().toISOString(),
      }),
    );
  }

  logUpdateUserStatus(params: {
    actorId: string;
    targetUserId: string;
    previousIsActive: boolean;
    nextIsActive: boolean;
  }): void {
    this.logger.warn(
      JSON.stringify({
        action: 'updateUserStatus',
        actorId: params.actorId,
        targetUserId: params.targetUserId,
        previousIsActive: params.previousIsActive,
        nextIsActive: params.nextIsActive,
        happenedAt: new Date().toISOString(),
      }),
    );
  }

  logReconcilePayment(params: {
    actorId: string;
    paymentId: string;
    outcome: string;
  }): void {
    this.logger.warn(
      JSON.stringify({
        action: 'reconcilePayment',
        actorId: params.actorId,
        paymentId: params.paymentId,
        outcome: params.outcome,
        happenedAt: new Date().toISOString(),
      }),
    );
  }
}

import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { resolveAdminPagination } from './admin-pagination.util';
import { AdminAuditLogService } from './admin-audit-log.service';
import { AdminPaginationDto } from './dto/admin-pagination.dto';

type MutableAdminUser = {
  id: string;
  role: Role;
  isActive: boolean;
};

@Injectable()
export class AdminUsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AdminAuditLogService,
  ) {}

  async listUsers(query?: string, pagination?: AdminPaginationDto) {
    const q = query?.trim();
    const page = resolveAdminPagination(pagination);

    return this.prisma.user.findMany({
      where: q ? this.buildSearchWhere(q) : undefined,
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        role: true,
        isActive: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
      skip: page.skip,
      take: page.take,
    });
  }

  async getUserById(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        role: true,
        isActive: true,
        isDriverMode: true,
        phone: true,
        bio: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!user) {
      throw new NotFoundException('Utilisateur introuvable');
    }

    return user;
  }

  async updateUserStatus(actorId: string, userId: string, isActive: boolean) {
    const result = await this.prisma.$transaction(
      (tx) => this.updateUserStatusTx(tx, actorId, userId, isActive),
      { isolationLevel: 'Serializable' },
    );

    this.auditLog.logUpdateUserStatus({
      actorId,
      targetUserId: userId,
      previousIsActive: result.previousIsActive,
      nextIsActive: isActive,
    });

    return result.user;
  }

  async updateUserRole(actorId: string, userId: string, role: Role) {
    const result = await this.prisma.$transaction(
      (tx) => this.updateUserRoleTx(tx, actorId, userId, role),
      { isolationLevel: 'Serializable' },
    );

    this.auditLog.logUpdateUserRole({
      actorId,
      targetUserId: userId,
      previousRole: result.previousRole,
      nextRole: role,
    });

    return result.user;
  }

  private buildSearchWhere(q: string): Prisma.UserWhereInput {
    return {
      OR: [
        { email: { contains: q, mode: 'insensitive' } },
        { firstName: { contains: q, mode: 'insensitive' } },
        { lastName: { contains: q, mode: 'insensitive' } },
      ],
    };
  }

  private async updateUserStatusTx(
    tx: Prisma.TransactionClient,
    actorId: string,
    userId: string,
    isActive: boolean,
  ) {
    const user = await this.getUserForMutation(tx, userId);
    this.assertNoSelfDisable(actorId, userId, user.isActive, isActive);
    await this.assertNotRemovingLastActiveAdmin(tx, user, user.role, isActive);

    const updated = await tx.user.update({
      where: { id: userId },
      data: { isActive },
      select: this.userUpdateSelect(),
    });

    if (user.isActive && !isActive) {
      await this.revokeRefreshTokens(tx, userId);
    }

    return { user: updated, previousIsActive: user.isActive };
  }

  private async updateUserRoleTx(
    tx: Prisma.TransactionClient,
    actorId: string,
    userId: string,
    role: Role,
  ) {
    const user = await this.getUserForMutation(tx, userId);
    this.assertNoSelfDemotion(actorId, userId, user.role, role);
    await this.assertNotRemovingLastActiveAdmin(tx, user, role, user.isActive);

    const updated = await tx.user.update({
      where: { id: userId },
      data: { role, isDriverMode: role === Role.CONDUCTEUR },
      select: this.userUpdateSelect(),
    });

    if (user.role !== role) {
      await this.revokeRefreshTokens(tx, userId);
    }

    return { user: updated, previousRole: user.role };
  }

  private async getUserForMutation(
    tx: Prisma.TransactionClient,
    userId: string,
  ): Promise<MutableAdminUser> {
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true, isActive: true },
    });

    if (!user) {
      throw new NotFoundException('Utilisateur introuvable');
    }

    return user;
  }

  private assertNoSelfDemotion(
    actorId: string,
    userId: string,
    currentRole: Role,
    nextRole: Role,
  ): void {
    if (actorId === userId && currentRole === Role.ADMIN && nextRole !== Role.ADMIN) {
      throw new ConflictException('Auto-demotion admin interdite');
    }
  }

  private assertNoSelfDisable(
    actorId: string,
    userId: string,
    currentIsActive: boolean,
    nextIsActive: boolean,
  ): void {
    if (actorId === userId && currentIsActive && !nextIsActive) {
      throw new ConflictException('Auto-desactivation admin interdite');
    }
  }

  private async assertNotRemovingLastActiveAdmin(
    tx: Prisma.TransactionClient,
    user: MutableAdminUser,
    nextRole: Role,
    nextIsActive: boolean,
  ): Promise<void> {
    const removesActiveAdmin =
      user.role === Role.ADMIN &&
      user.isActive &&
      (nextRole !== Role.ADMIN || !nextIsActive);
    if (!removesActiveAdmin) {
      return;
    }

    const activeAdminCount = await tx.user.count({
      where: { role: Role.ADMIN, isActive: true },
    });

    if (activeAdminCount <= 1) {
      throw new ConflictException('Impossible de retirer le dernier admin actif');
    }
  }

  private async revokeRefreshTokens(
    tx: Prisma.TransactionClient,
    userId: string,
  ): Promise<void> {
    await tx.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private userUpdateSelect() {
    return {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      role: true,
      isActive: true,
      isDriverMode: true,
      updatedAt: true,
    } as const;
  }
}

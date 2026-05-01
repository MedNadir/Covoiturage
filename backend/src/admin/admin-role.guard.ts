import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import type { JwtPayload } from '../common/types/jwt-payload.interface';
import { PrismaService } from '../prisma/prisma.service';

/**
 * AdminRoleGuard
 *
 * Rôle :
 *   Garde-barrière qui n'autorise l'accès qu'aux comptes ADMIN actifs.
 *
 * Pourquoi :
 *   - Le JWT seul ne suffit pas : un compte peut avoir été désactivé après
 *     l'émission du token. On revérifie donc `role` ET `isActive` en base
 *     à chaque requête sensible.
 *
 * Sécurité :
 *   - À utiliser conjointement avec JwtAuthGuard (on lit `req.user.sub`).
 *   - Lance ForbiddenException sans révéler la cause exacte.
 */
@Injectable()
export class AdminRoleGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<{ user?: JwtPayload }>();
    const userId = request.user?.sub;
    if (!userId) {
      throw new ForbiddenException('Acces admin refuse');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true, isActive: true },
    });
    const hasAdminAccess =
      user?.role === Role.ADMIN && user?.isActive === true;

    if (!hasAdminAccess) {
      throw new ForbiddenException('Acces admin refuse');
    }

    return true;
  }
}

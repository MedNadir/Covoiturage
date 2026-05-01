import { ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';

/**
 * JwtAuthGuard (Core)
 *
 * Guard global qui étend la stratégie Passport `jwt`.
 * - Vérifie si la route est annotée `@Public()` (via la clé metadata `IS_PUBLIC_KEY`) :
 *   - si publique (true) : autorise sans token
 *   - sinon : délègue à `AuthGuard('jwt')` pour valider le JWT
 *
 * Usage : appliqué globalement. Les routes publiques doivent être marquées avec @Public().
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private readonly reflector: Reflector) {
    super();
  }

  canActivate(context: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    // Si la route est explicitement publique, autoriser sans JWT
    if (isPublic === true) {
      return true;
    }

    // Sinon, valider le JWT
    return super.canActivate(context);
  }
}

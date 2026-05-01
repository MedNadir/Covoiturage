import { Injectable, ExecutionContext } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { ThrottlerRequest } from '@nestjs/throttler/dist/throttler.guard.interface';
import { createHash } from 'crypto';
import type { Request } from 'express';

const ONE_MINUTE_MS = 60_000;
const LOGIN_CREDENTIAL_TTL_PRODUCTION_MS = 5 * ONE_MINUTE_MS;
const LOGIN_CREDENTIAL_TTL_NON_PRODUCTION_MS = 2 * ONE_MINUTE_MS;
const LOGIN_CREDENTIAL_LIMIT_PRODUCTION = 8;
const LOGIN_CREDENTIAL_LIMIT_NON_PRODUCTION = 25;

function isProduction(): boolean {
  return (process.env.NODE_ENV ?? 'development') === 'production';
}

function resolveCredentialLimit(): number {
  return isProduction()
    ? LOGIN_CREDENTIAL_LIMIT_PRODUCTION
    : LOGIN_CREDENTIAL_LIMIT_NON_PRODUCTION;
}

function resolveCredentialTtlMs(): number {
  return isProduction()
    ? LOGIN_CREDENTIAL_TTL_PRODUCTION_MS
    : LOGIN_CREDENTIAL_TTL_NON_PRODUCTION_MS;
}

/**
 * Throttler dedie a /auth/login :
 * - garde la limite IP globale via le ThrottlerGuard global (decorateur @Throttle),
 * - ajoute ici une limite credential (IP + email) plus stricte mais sur fenetre courte.
 *
 * Cette approche limite le brute-force cible tout en reduisant le risque de DoS
 * prolonge d'un compte (pas de blocage 15 minutes apres quelques tentatives).
 * TODO: add CAPTCHA/progressive challenge after repeated failures.
 *
 * S'utilise via @UseGuards en complement du ThrottlerGuard global et
 * conserve les memes options @Throttle({ auth: { ... } }) du controller.
 */
@Injectable()
export class LoginThrottlerGuard extends ThrottlerGuard {
  protected async handleRequest(requestProps: ThrottlerRequest): Promise<boolean> {
    if (requestProps.throttler.name !== 'auth') {
      return super.handleRequest(requestProps);
    }

    const credentialLimit = resolveCredentialLimit();
    const credentialTtlMs = resolveCredentialTtlMs();

    return super.handleRequest({
      ...requestProps,
      limit: credentialLimit,
      ttl: credentialTtlMs,
      blockDuration: credentialTtlMs,
    });
  }

  protected async getTracker(req: Request): Promise<string> {
    const ip = this.getClientIp(req);
    const email = this.getNormalizedEmail(req);
    if (!email) return ip;
    const emailHash = createHash('sha1').update(email).digest('hex').slice(0, 16);
    return `${ip}:${emailHash}`;
  }

  // ExecutionContext attendu par la signature de la classe parente.
  // Conserve via override defaut.
  protected async getTrackerFromContext(
    context: ExecutionContext,
  ): Promise<string> {
    const req = context.switchToHttp().getRequest<Request>();
    return this.getTracker(req);
  }

  private getClientIp(req: Request): string {
    return (req.ips && req.ips.length > 0 ? req.ips[0] : req.ip) ?? 'unknown';
  }

  private getNormalizedEmail(req: Request): string {
    const body = (req.body ?? {}) as { email?: unknown };
    const emailRaw = typeof body.email === 'string' ? body.email : '';
    return emailRaw.trim().toLowerCase();
  }
}

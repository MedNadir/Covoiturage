import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import type Redis from 'ioredis';
import { REDIS } from '../redis/redis.module';
import { AppLoggerService } from '../core/logger/app-logger.service';

function readCookie(req: any, name: string): string | null {
  const cookieHeader = req?.headers?.cookie;
  if (!cookieHeader || typeof cookieHeader !== 'string') return null;

  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx < 0) continue;
    const key = pair.slice(0, idx).trim();
    if (key !== name) continue;
    const value = pair.slice(idx + 1).trim();
    return decodeURIComponent(value);
  }

  return null;
}

/**
 * JwtStrategy
 * - Valide le JWT et expose le payload sur request.user
 */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy as any) {
  private readonly isProd: boolean;
  private redisDegradedWarningLogged = false;

  constructor(
    config: ConfigService,
    private readonly logger: AppLoggerService,
    @Inject(REDIS) private readonly redis?: Redis,
  ) {
    super({
      jwtFromRequest: (req: any): string | null => {
        if (!req || !req.headers) return null;

        const cookieToken = readCookie(req, 'access_token');
        if (cookieToken) {
          req.__rawAccessToken = cookieToken;
          return cookieToken;
        }

        const authHeader =
          req.headers['authorization'] || req.headers['Authorization'];
        if (!authHeader) return null;
        const parts = authHeader.split(' ');
        if (parts.length !== 2) return null;
        const scheme = parts[0];
        const token = parts[1];
        if (!/^Bearer$/i.test(scheme)) return null;
        req.__rawAccessToken = token;
        return token;
      },
      ignoreExpiration: false,
      secretOrKey: config.getOrThrow<string>('JWT_SECRET'),
      passReqToCallback: true,
    });
    this.isProd = (config.get<string>('NODE_ENV') ?? 'development') === 'production';
  }

  async validate(req: any, payload: Record<string, unknown>) {
    // On relit le token brut pour verifier s'il a ete blackliste au logout.
    const directToken =
      typeof req?.__rawAccessToken === 'string' ? req.__rawAccessToken : '';
    const authHeader =
      req?.headers?.authorization ?? req?.headers?.Authorization;
    const headerToken =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice('Bearer '.length).trim()
        : '';
    const cookieToken = readCookie(req, 'access_token') ?? '';
    const token = directToken || headerToken || cookieToken;

    if (!token) {
      return payload;
    }

    if (!this.redis) {
      if (this.isProd) {
        this.logRedisDegradedOnce('redis_client_missing');
        throw new UnauthorizedException('Session indisponible');
      }
      return payload;
    }

    if (token) {
      let revoked: string | null = null;
      try {
        revoked = await Promise.race([
          this.redis.get(`bl:jwt:${token}`),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 300)),
        ]);
      } catch (error) {
        if (this.isProd) {
          this.logRedisDegradedOnce((error as Error).message);
          throw new UnauthorizedException('Session indisponible');
        }
      }

      if (revoked) {
        throw new UnauthorizedException('Token revoque');
      }
    }

    return payload;
  }

  private logRedisDegradedOnce(reason: string): void {
    if (this.redisDegradedWarningLogged) {
      return;
    }
    this.redisDegradedWarningLogged = true;
    this.logger.warn(`jwt_blacklist_redis_unavailable:${reason}`);
  }
}

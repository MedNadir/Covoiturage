import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { ConfigService } from '@nestjs/config';
import { LoginThrottlerGuard } from './login-throttler.guard';
import type { Request, Response } from 'express';
import { AuthService, type GoogleProfileData } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { LogoutDto } from './dto/logout.dto';
import type { LogoutResponse } from './dto/logout.response';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { AppLoggerService } from '../core/logger/app-logger.service';
import { Public } from '../common/decorators/public.decorator';
import { JwtAuthGuard } from '../core/guards/jwt-auth.guard';
import { GoogleAuthGuard } from './guards/google-auth.guard';

const ONE_MINUTE_MS = 60_000;
const FIVE_MINUTES_MS = 5 * ONE_MINUTE_MS;
const TWO_MINUTES_MS = 2 * ONE_MINUTE_MS;
const LOGIN_IP_LIMIT_PRODUCTION = 30;
const LOGIN_IP_LIMIT_NON_PRODUCTION = 120;

function isProduction(): boolean {
  return (process.env.NODE_ENV ?? 'development') === 'production';
}

function resolveLoginIpLimit(): number {
  return isProduction()
    ? LOGIN_IP_LIMIT_PRODUCTION
    : LOGIN_IP_LIMIT_NON_PRODUCTION;
}

function resolveLoginIpTtlMs(): number {
  return isProduction()
    ? FIVE_MINUTES_MS
    : TWO_MINUTES_MS;
}

/**
 * AuthController
 *
 * Expose les endpoints d'authentification:
 *  - POST /auth/register
 *  - POST /auth/login
 *  - POST /auth/refresh
 *  - POST /auth/logout
 *
 * Delegue la logique metier a `AuthService` et ecrit des logs via `AppLoggerService`.
 * Les DTOs `RegisterDto` et `LoginDto` definissent la forme des requetes.
 */
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly logger: AppLoggerService,
    private readonly configService: ConfigService,
  ) {}

  /**
   * POST /auth/register
   *
   * Cree un utilisateur, demarre une session et pose les cookies HttpOnly.
   * - RequestBody: RegisterDto
   * - Responses: 201 (created) | 400 (validation) | 409 (conflict)
  */
  @Public()
  @Throttle({ auth: { limit: 20, ttl: ONE_MINUTE_MS } })
  @Post('register')
  async register(
    @Body() dto: RegisterDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    this.logger.logHttp({ event: 'auth_register', email: dto.email });
    try {
      return await this.authService.register(dto, res);
    } catch (err) {
      this.logger.error(
        'auth_register_failed',
        (err as Error).stack,
        AuthController.name,
      );
      throw err;
    }
  }

  /**
   * POST /auth/login
   *
   * Authentifie l'utilisateur, demarre une session et pose les cookies HttpOnly.
   * - RequestBody: LoginDto
   * - Responses: 200 (ok) | 401 (unauthorized) | 400 (validation)
  */
  @Public()
  @UseGuards(LoginThrottlerGuard)
  @SkipThrottle({ default: true })
  // Limite IP globale (guard global). La limite credential (IP+email)
  // est appliquee par LoginThrottlerGuard avec une fenetre plus courte.
  @Throttle({
    auth: { limit: resolveLoginIpLimit(), ttl: resolveLoginIpTtlMs() },
  })
  @Post('login')
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    this.logger.logHttp({ event: 'auth_login', email: dto.email });
    try {
      return await this.authService.login(dto, res);
    } catch (err) {
      this.logger.error(
        'auth_login_failed',
        (err as Error).stack,
        AuthController.name,
      );
      throw err;
    }
  }

  /**
   * POST /auth/refresh
   *
   * Tourne le refresh token et reemet de nouveaux cookies HttpOnly de session.
   * - Cookie requis: refresh_token
   * - Responses: 200 (ok) | 401 (unauthorized)
  */
  @Public()
  @Throttle({ auth: { limit: 120, ttl: ONE_MINUTE_MS } })
  @HttpCode(200)
  @Post('refresh')
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ success: true }> {
    return this.authService.refresh(req, res);
  }

  /**
   * POST /auth/logout
   *
   * Termine la session:
   * - revocation du refresh token (et deviceId si fourni),
   * - blacklist best-effort de l'access token,
   * - expiration des cookies HttpOnly.
   * - RequestBody: LogoutDto (optionnel)
   * - Responses: 200 (ok)
   */
  @Public()
  @HttpCode(200)
  @Post('logout')
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() dto: LogoutDto,
  ): Promise<LogoutResponse> {
    return this.authService.logout(req, res, dto);
  }

  @Public()
  @Throttle({ auth: { limit: 60, ttl: ONE_MINUTE_MS } })
  @HttpCode(200)
  @Post('forgot-password')
  async forgotPassword(@Body() dto: ForgotPasswordDto): Promise<{
    success: true;
    message: string;
    resetToken?: string;
  }> {
    return this.authService.requestPasswordReset(dto.email);
  }

  @Public()
  @Throttle({ auth: { limit: 60, ttl: ONE_MINUTE_MS } })
  @HttpCode(200)
  @Post('reset-password')
  async resetPassword(@Body() dto: ResetPasswordDto): Promise<{
    success: true;
    message: string;
  }> {
    return this.authService.resetPassword(dto.token, dto.newPassword);
  }

  @Public()
  @UseGuards(GoogleAuthGuard)
  @Throttle({ auth: { limit: 30, ttl: ONE_MINUTE_MS } })
  @Get('google')
  googleLogin(): void {
    // Passport declenche la redirection Google.
  }

  @Public()
  @UseGuards(GoogleAuthGuard)
  @Throttle({ auth: { limit: 60, ttl: ONE_MINUTE_MS } })
  @Get('google/callback')
  async googleCallback(@Req() req: Request, @Res() res: Response) {
    const result = await this.authService.validateGoogleUser(
      req.user as GoogleProfileData,
      res,
    );

    const frontendUrl = this.configService.get<string>(
      'FRONTEND_URL',
      'http://localhost:5173',
    );
    const path =
      result.user.role === 'ADMIN' ? '/admin/dashboard' : '/dashboard';
    const redirectUrl = new URL(path, frontendUrl);
    redirectUrl.searchParams.set('auth', 'google');
    res.redirect(302, redirectUrl.toString());
  }

  @UseGuards(JwtAuthGuard)
  @HttpCode(200)
  @Get('ws-token')
  getWsToken(@Req() req: Request): { token: string | null } {
    const token =
      this.getBearerToken(req) ?? this.readCookie(req, 'access_token');
    return { token };
  }

  private getBearerToken(req: Request): string | null {
    const authHeader = req.headers.authorization ?? '';
    if (!authHeader.startsWith('Bearer ')) {
      return null;
    }

    const token = authHeader.slice('Bearer '.length).trim();
    return token || null;
  }

  private readCookie(req: Request, name: string): string | null {
    const cookieHeader = req.headers.cookie;
    if (!cookieHeader) {
      return null;
    }

    const pairs = cookieHeader.split(';');
    for (const pair of pairs) {
      const idx = pair.indexOf('=');
      if (idx < 0) {
        continue;
      }

      const key = pair.slice(0, idx).trim();
      if (key !== name) {
        continue;
      }

      return decodeURIComponent(pair.slice(idx + 1).trim());
    }

    return null;
  }
}


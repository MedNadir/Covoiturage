import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Prisma, Role, User } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes, randomUUID } from 'crypto';
import type { Request, Response } from 'express';
import type Redis from 'ioredis';
import { MESSAGES } from '../common/constants/messages';
import { AppLoggerService } from '../core/logger/app-logger.service';
import { JwtPayload } from '../common/types/jwt-payload.interface';
import { PrismaService } from '../prisma/prisma.service';
import { REDIS } from '../redis/redis.module';
import { LoginDto } from './dto/login.dto';
import { MailService } from './mail.service';
import { LogoutDto } from './dto/logout.dto';
import type { LogoutResponse } from './dto/logout.response';
import { RegisterDto } from './dto/register.dto';

type PublicUser = Pick<
  User,
  | 'id'
  | 'email'
  | 'role'
  | 'isActive'
  | 'isDriverMode'
  | 'createdAt'
  | 'updatedAt'
  | 'firstName'
  | 'lastName'
  | 'profileImageUrl'
> & {
  isDriver: boolean;
};

export type GoogleProfileData = {
  googleId: string;
  email: string;
  firstName?: string | null;
  lastName?: string | null;
  avatar?: string | null;
};

const ACCESS_COOKIE = 'access_token';
const REFRESH_COOKIE = 'refresh_token';
const CSRF_COOKIE = 'csrf_token';
const ONE_DAY_SECONDS = 24 * 60 * 60;

/**
 * AuthService
 *
 * Rôle :
 *   Cœur de l'authentification. Gère l'inscription, la connexion locale,
 *   la connexion Google, la rotation des refresh tokens, la déconnexion
 *   et le reset de mot de passe.
 *
 * Pourquoi c'est important :
 *   - Source de vérité pour l'identité utilisateur côté backend.
 *   - Pose les cookies HttpOnly (access + refresh) et un cookie CSRF
 *     lisible par le frontend pour le double-submit pattern.
 *
 * Sécurité :
 *   - Mots de passe hashés via bcrypt (cost 10/12).
 *   - Refresh tokens hashés (sha256) avant stockage : la base ne contient
 *     jamais le secret en clair.
 *   - Détection de rejeu : si un refresh déjà utilisé est présenté, toute
 *     la famille est révoquée (compromis présumé) → reconnexion forcée.
 *   - Blacklist Redis (best-effort) des access tokens à la déconnexion.
 *   - Reset password : token au format "id.secret" stocké hashé (bcrypt),
 *     usage unique avec TTL 15 min, révoque tous les refresh tokens à
 *     la confirmation.
 *
 * Concurrence :
 *   - La rotation du refresh token utilise un updateMany conditionnel
 *     dans une transaction afin qu'un seul refresh concurrent réussisse.
 */
@Injectable()
export class AuthService {
  private readonly isProd: boolean;
  private readonly accessTokenTtlSec: number;
  private readonly refreshTokenTtlSec: number;
  private blacklistRedisWarningLogged = false;

  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly logger: AppLoggerService,
    private readonly mailService: MailService,
    @Inject(REDIS) private readonly redis?: Redis,
  ) {
    this.isProd =
      (this.configService.get<string>('NODE_ENV') ?? 'development') ===
      'production';
    this.accessTokenTtlSec = Number(
      this.configService.get<string>('ACCESS_TOKEN_TTL_SEC') ?? 900,
    );
    const refreshDays = Number(
      this.configService.get<string>('REFRESH_TOKEN_TTL_DAYS') ?? 7,
    );
    this.refreshTokenTtlSec = refreshDays * ONE_DAY_SECONDS;
  }

  private normalizeEmail(input: unknown): string | null {
    if (typeof input !== 'string') return null;
    const value = input.trim().toLowerCase();
    return value || null;
  }

  private getPublicUser(user: User): PublicUser {
    return {
      id: user.id,
      email: user.email,
      role: user.role,
      isActive: user.isActive,
      isDriverMode: user.isDriverMode,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
      firstName: user.firstName,
      lastName: user.lastName,
      profileImageUrl: user.profileImageUrl,
      isDriver: user.isDriverMode,
    };
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private issueAccessToken(payload: JwtPayload): string {
    return this.jwtService.sign(payload, {
      expiresIn: `${this.accessTokenTtlSec}s`,
    });
  }

  private generateRefreshToken(): string {
    return randomBytes(48).toString('hex');
  }

  private readCookie(req: Request, name: string): string | null {
    const cookieHeader = req.headers.cookie;
    if (!cookieHeader) return null;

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

  private setAuthCookies(
    res: Response,
    accessToken: string,
    refreshToken: string,
  ) {
    const csrfToken = randomBytes(32).toString('hex');

    res.cookie(ACCESS_COOKIE, accessToken, {
      httpOnly: true,
      secure: this.isProd,
      sameSite: 'lax',
      maxAge: this.accessTokenTtlSec * 1000,
      path: '/',
    });

    res.cookie(REFRESH_COOKIE, refreshToken, {
      httpOnly: true,
      secure: this.isProd,
      sameSite: 'lax',
      maxAge: this.refreshTokenTtlSec * 1000,
      path: '/',
    });

    // Cookie lisible par le frontend pour le header X-CSRF-Token
    res.cookie(CSRF_COOKIE, csrfToken, {
      httpOnly: false,
      secure: this.isProd,
      sameSite: 'lax',
      maxAge: this.refreshTokenTtlSec * 1000,
      path: '/',
    });
  }

  private clearAuthCookies(res: Response) {
    res.cookie(ACCESS_COOKIE, '', {
      httpOnly: true,
      secure: this.isProd,
      sameSite: 'lax',
      expires: new Date(0),
      path: '/',
    });
    res.cookie(REFRESH_COOKIE, '', {
      httpOnly: true,
      secure: this.isProd,
      sameSite: 'lax',
      expires: new Date(0),
      path: '/',
    });
    res.cookie(CSRF_COOKIE, '', {
      httpOnly: false,
      secure: this.isProd,
      sameSite: 'lax',
      expires: new Date(0),
      path: '/',
    });
  }

  private async persistRefreshToken(
    userId: string,
    token: string,
    deviceId?: string | null,
    tx?: Prisma.TransactionClient,
    familyId?: string,
    parentId?: string | null,
  ) {
    const prisma = tx ?? this.prisma;
    const expiresAt = new Date(Date.now() + this.refreshTokenTtlSec * 1000);
    const refreshTokenId = randomUUID();

    await prisma.refreshToken.create({
      data: {
        id: refreshTokenId,
        userId,
        tokenHash: this.hashToken(token),
        expiresAt,
        deviceId: deviceId?.trim() || null,
        familyId: familyId ?? refreshTokenId,
        parentId: parentId ?? null,
      },
    });
  }

  private async revokeRefreshTokenFamily(
    familyId: string,
    compromised: boolean,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const prisma = tx ?? this.prisma;

    await prisma.refreshToken.updateMany({
      where: {
        familyId,
        OR: [{ revokedAt: null }, { compromisedAt: null }],
      },
      data: {
        revokedAt: new Date(),
        ...(compromised ? { compromisedAt: new Date() } : {}),
      },
    });
  }

  private async revokeRefreshToken(rawToken?: string | null) {
    if (!rawToken) return;
    const tokenHash = this.hashToken(rawToken);
    await this.prisma.refreshToken.updateMany({
      where: {
        tokenHash,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });
  }

  private getBearerToken(req: Request): string | null {
    const authHeader = req.headers.authorization ?? '';
    if (authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice('Bearer '.length).trim();
      return token || null;
    }
    return null;
  }

  private async revokeAccessToken(accessToken?: string | null) {
    const token = accessToken?.trim();
    if (!token) return;

    const decoded = this.jwtService.decode(token);
    if (typeof decoded !== 'object' || decoded === null) return;

    const maybeExp = (decoded as Record<string, unknown>).exp;
    const exp =
      typeof maybeExp === 'number'
        ? maybeExp
        : typeof maybeExp === 'string' && /^\d+$/.test(maybeExp)
          ? Number(maybeExp)
          : undefined;

    const now = Math.floor(Date.now() / 1000);
    const ttl = exp ? Math.max(exp - now, 0) : this.accessTokenTtlSec;
    if (ttl <= 0) return;

    if (!this.redis) {
      if (this.isProd) {
        throw new ServiceUnavailableException(
          'Deconnexion temporairement indisponible (Redis blacklist)',
        );
      }
      this.logBlacklistRedisDegradedOnce('redis_client_missing');
      return;
    }

    try {
      await Promise.race([
        this.redis.set(`bl:jwt:${token}`, '1', 'EX', ttl),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('redis_timeout')), 300),
        ),
      ]);
    } catch (error) {
      if (this.isProd) {
        this.logger.error(
          `access_token_blacklist_failed:${(error as Error).message}`,
          (error as Error).stack,
          AuthService.name,
        );
        throw new ServiceUnavailableException(
          'Deconnexion temporairement indisponible (Redis blacklist)',
        );
      }
      this.logBlacklistRedisDegradedOnce((error as Error).message);
    }
  }

  private logBlacklistRedisDegradedOnce(reason: string): void {
    if (this.blacklistRedisWarningLogged) {
      return;
    }

    this.blacklistRedisWarningLogged = true;
    this.logger.warn(`access_token_blacklist_degraded:${reason}`);
  }

  private async issueSession(
    user: User,
    res: Response,
    deviceId?: string | null,
  ) {
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
    };
    const accessToken = this.issueAccessToken(payload);
    const refreshToken = this.generateRefreshToken();

    await this.persistRefreshToken(user.id, refreshToken, deviceId);
    this.setAuthCookies(res, accessToken, refreshToken);
  }

  /**
   * Rôle : crée un utilisateur PASSAGER, démarre la session et pose les cookies.
   * Pourquoi : flux unique d'inscription + login pour réduire la friction.
   * Sécurité : email normalisé (trim + lowercase), unicité vérifiée, mot de
   *   passe hashé bcrypt avant stockage.
   */
  async register(
    dto: RegisterDto,
    res: Response,
  ): Promise<{ user: PublicUser; message: string }> {
    if (!dto) {
      throw new BadRequestException('Payload invalide');
    }

    const email = this.normalizeEmail(dto.email);
    if (
      !email ||
      typeof dto.password !== 'string' ||
      dto.password.trim() === ''
    ) {
      throw new BadRequestException('Payload invalide');
    }

    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException(MESSAGES.AUTH.EMAIL_ALREADY_USED);
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);
    const user = await this.prisma.user.create({
      data: {
        email,
        passwordHash,
        firstName:
          typeof dto.firstName === 'string' ? dto.firstName.trim() : null,
        lastName: typeof dto.lastName === 'string' ? dto.lastName.trim() : null,
        role: Role.PASSAGER,
      },
    });

    await this.issueSession(user, res);
    return {
      user: this.getPublicUser(user),
      message: 'Inscription reussie',
    };
  }

  /**
   * Rôle : authentifie l'utilisateur via email/mot de passe.
   * Sécurité : message d'erreur générique (INVALID_CREDENTIALS) que l'utilisateur
   *   existe ou non, pour éviter l'énumération de comptes. Le throttling IP+email
   *   complet est appliqué par LoginThrottlerGuard en amont.
   */
  async login(
    dto: LoginDto,
    res: Response,
  ): Promise<{ user: PublicUser; message: string }> {
    if (!dto) {
      throw new BadRequestException('Payload invalide');
    }

    const email = this.normalizeEmail(dto.email);
    if (
      !email ||
      typeof dto.password !== 'string' ||
      dto.password.trim() === ''
    ) {
      throw new BadRequestException('Payload invalide');
    }

    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) {
      throw new UnauthorizedException(MESSAGES.AUTH.INVALID_CREDENTIALS);
    }

    const passwordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!passwordValid) {
      throw new UnauthorizedException(MESSAGES.AUTH.INVALID_CREDENTIALS);
    }

    await this.issueSession(user, res);
    return {
      user: this.getPublicUser(user),
      message: 'Connexion reussie',
    };
  }

  async validateGoogleUser(
    profileData: GoogleProfileData,
    res: Response,
  ): Promise<{ user: PublicUser; message: string }> {
    const email = this.normalizeEmail(profileData.email);
    if (!email) {
      throw new UnauthorizedException('Email Google manquant');
    }

    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      await this.issueSession(existing, res);
      return {
        user: this.getPublicUser(existing),
        message: 'Connexion Google reussie',
      };
    }

    const unusablePasswordHash = await bcrypt.hash(
      `oauth-google:${profileData.googleId}:${randomBytes(32).toString('hex')}`,
      12,
    );

    const user = await this.prisma.user.create({
      data: {
        email,
        passwordHash: unusablePasswordHash,
        firstName:
          typeof profileData.firstName === 'string'
            ? profileData.firstName.trim() || null
            : null,
        lastName:
          typeof profileData.lastName === 'string'
            ? profileData.lastName.trim() || null
            : null,
        profileImageUrl:
          typeof profileData.avatar === 'string'
            ? profileData.avatar.trim() || null
            : null,
        role: Role.PASSAGER,
      },
    });

    await this.issueSession(user, res);
    return {
      user: this.getPublicUser(user),
      message: 'Connexion Google reussie',
    };
  }

  /**
   * Rôle : rotation du refresh token (pattern "refresh token rotation").
   *
   * Pourquoi :
   *   - À chaque appel /auth/refresh, on remet un NOUVEAU refresh token et
   *     on marque l'ancien comme `usedAt`.
   *   - Si quelqu'un rejoue un refresh déjà consommé (cas vol), toute la
   *     famille (familyId) est révoquée → l'attaquant ET la victime sont
   *     déconnectés, on force une reconnexion explicite.
   *
   * Sécurité :
   *   - Token comparé via hash sha256 (le secret n'est pas en base).
   *   - La consommation atomique se fait via updateMany conditionnel
   *     dans une transaction pour éviter les courses concurrentes.
   */
  async refresh(req: Request, res: Response): Promise<{ success: true }> {
    const rawRefreshToken = this.readCookie(req, REFRESH_COOKIE);
    if (!rawRefreshToken) {
      throw new UnauthorizedException('Refresh token manquant');
    }

    const tokenHash = this.hashToken(rawRefreshToken);

    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!stored) {
      this.clearAuthCookies(res);
      throw new UnauthorizedException('Session invalide');
    }

    const now = Date.now();
    const isExpired = stored.expiresAt.getTime() <= now;

    if (stored.compromisedAt || isExpired) {
      await this.revokeRefreshTokenFamily(stored.familyId, true);
      this.clearAuthCookies(res);
      throw new UnauthorizedException('Session compromisee, reconnexion requise');
    }

    // Reutilisation detectee d'un token deja tourne => famille compromise.
    if (stored.usedAt) {
      await this.revokeRefreshTokenFamily(stored.familyId, true);
      this.clearAuthCookies(res);
      throw new UnauthorizedException('Session compromisee, reconnexion requise');
    }

    if (stored.revokedAt) {
      this.clearAuthCookies(res);
      throw new UnauthorizedException('Session invalide');
    }

    await this.prisma.$transaction(async (tx) => {
      const consume = await tx.refreshToken.updateMany({
        where: {
          id: stored.id,
          usedAt: null,
          revokedAt: null,
          compromisedAt: null,
          expiresAt: { gt: new Date() },
        },
        data: {
          usedAt: new Date(),
          revokedAt: new Date(),
        },
      });

      if (consume.count !== 1) {
        await this.revokeRefreshTokenFamily(stored.familyId, true, tx);
        throw new UnauthorizedException('Session compromisee, reconnexion requise');
      }

      const payload: JwtPayload = {
        sub: stored.user.id,
        email: stored.user.email,
        role: stored.user.role,
      };

      const accessToken = this.issueAccessToken(payload);
      const nextRefreshToken = this.generateRefreshToken();

      await this.persistRefreshToken(
        stored.user.id,
        nextRefreshToken,
        stored.deviceId,
        tx,
        stored.familyId,
        stored.id,
      );

      this.setAuthCookies(res, accessToken, nextRefreshToken);
    });

    return { success: true };
  }

  /**
   * Rôle : termine la session utilisateur.
   * - Révoque le refresh token courant (et tous ceux du `deviceId` fourni).
   * - Tente de blacklister l'access token côté Redis jusqu'à expiration.
   * - Efface les cookies HttpOnly côté navigateur.
   * Idempotent : peut être appelé plusieurs fois sans erreur.
   */
  async logout(
    req: Request,
    res: Response,
    dto: LogoutDto,
  ): Promise<LogoutResponse> {
    const accessToken =
      this.getBearerToken(req) ?? this.readCookie(req, ACCESS_COOKIE);
    const refreshToken = this.readCookie(req, REFRESH_COOKIE);

    await this.revokeAccessToken(accessToken);
    await this.revokeRefreshToken(refreshToken);

    if (dto?.deviceId) {
      await this.prisma.refreshToken.updateMany({
        where: { deviceId: dto.deviceId.trim(), revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    this.clearAuthCookies(res);

    return {
      success: true,
      timestamp: new Date().toISOString(),
      message: 'Déconnecté',
    };
  }

  /**
   * Rôle : démarre un reset de mot de passe.
   * Sécurité :
   *   - Réponse identique que l'email existe ou non (anti-énumération).
   *   - Token à usage unique au format "id.secret", `secret` hashé bcrypt.
   *   - TTL court (15 min), token usage unique et réponse générique.
   *   - En dev: log contrôlé du lien pour tester sans SMTP.
   *   - En prod: provider email obligatoire.
   */
  async requestPasswordReset(emailRaw: string): Promise<{
    success: true;
    message: string;
    resetToken?: string;
  }> {
    const email = this.normalizeEmail(emailRaw);
    const genericMessage =
      'Si un compte existe pour cet email, un lien de reinitialisation a ete envoye';

    // Check global email configuration in production BEFORE user lookup to
    // avoid leaking whether an account exists when SMTP is missing.
    this.mailService.assertPasswordResetConfiguredOrThrow();

    if (!email) {
      return { success: true, message: genericMessage };
    }

    const user = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });

    if (!user) {
      return { success: true, message: genericMessage };
    }

    const tokenSecret = randomBytes(32).toString('hex');
    const tokenHash = await bcrypt.hash(tokenSecret, 10);
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

    const createdToken = await this.prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt,
      },
      select: { id: true },
    });

    // Format "tokenId.secret" : lookup DB par id, secret compare via bcrypt.
    const resetToken = `${createdToken.id}.${tokenSecret}`;
    const frontendUrl = this.configService.get<string>(
      'FRONTEND_URL',
      'http://localhost:5173',
    );
    const resetUrl = new URL('/reset-password', frontendUrl);
    resetUrl.searchParams.set('token', resetToken);

    await this.mailService.sendPasswordResetEmail(email, resetUrl.toString());

    const isProd =
      (this.configService.get<string>('NODE_ENV') ?? 'development') ===
      'production';

    if (!isProd) {
      this.logger.warn(`dev_password_reset_token_id:${createdToken.id}`);
      return {
        success: true,
        message: `${genericMessage} (mode dev)`,
        resetToken,
      };
    }

    return { success: true, message: genericMessage };
  }

  /**
   * Rôle : confirme le reset de mot de passe.
   * Sécurité :
   *   - Comparaison du secret en bcrypt (résiste au timing).
   *   - Le token est marqué `usedAt` de façon atomique → un seul reset réussit.
   *   - Tous les refresh tokens existants de l'utilisateur sont révoqués
   *     pour invalider toutes les sessions actives (mesure de sécurité).
   */
  async resetPassword(tokenRaw: string, newPasswordRaw: string): Promise<{
    success: true;
    message: string;
  }> {
    const token = tokenRaw.trim();
    const newPassword = newPasswordRaw.trim();

    const separator = token.indexOf('.');
    if (separator <= 0 || separator === token.length - 1) {
      throw new UnauthorizedException('Token de reinitialisation invalide');
    }

    const tokenId = token.slice(0, separator);
    const tokenSecret = token.slice(separator + 1);

    const stored = await this.prisma.passwordResetToken.findUnique({
      where: { id: tokenId },
      select: {
        id: true,
        userId: true,
        tokenHash: true,
        expiresAt: true,
        usedAt: true,
      },
    });

    if (!stored || stored.usedAt || stored.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedException('Token de reinitialisation invalide');
    }

    const tokenMatches = await bcrypt.compare(tokenSecret, stored.tokenHash);
    if (!tokenMatches) {
      throw new UnauthorizedException('Token de reinitialisation invalide');
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);

    await this.prisma.$transaction(async (tx) => {
      const markUsed = await tx.passwordResetToken.updateMany({
        where: {
          id: stored.id,
          usedAt: null,
          expiresAt: { gt: new Date() },
        },
        data: { usedAt: new Date() },
      });

      if (markUsed.count !== 1) {
        throw new UnauthorizedException('Token de reinitialisation invalide');
      }

      await tx.user.update({
        where: { id: stored.userId },
        data: { passwordHash },
      });

      await tx.refreshToken.updateMany({
        where: { userId: stored.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    });

    return {
      success: true,
      message: 'Mot de passe reinitialise',
    };
  }
}

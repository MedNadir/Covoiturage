import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { InternalServerErrorException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service';
import { AppLoggerService } from '../core/logger/app-logger.service';
import { MailService } from './mail.service';
import { PrismaService } from '../prisma/prisma.service';
import { REDIS } from '../redis/redis.module';

jest.mock('bcrypt', () => ({
  compare: jest.fn(),
  hash: jest.fn(),
}));

describe('AuthService', () => {
  let service: AuthService;
  let redisMock: { set: jest.Mock };
  let resMock: { cookie: jest.Mock };
  let prismaServiceMock: any;
  let mailServiceMock: {
    sendPasswordResetEmail: jest.Mock;
    assertPasswordResetConfiguredOrThrow: jest.Mock;
  };

  const jwtServiceMock = {
    sign: jest.fn().mockReturnValue('access-token'),
    decode: jest.fn(),
  };

  const configServiceMock = {
    get: jest.fn((key: string) => {
      const map: Record<string, string> = {
        NODE_ENV: 'test',
        ACCESS_TOKEN_TTL_SEC: '900',
        REFRESH_TOKEN_TTL_DAYS: '7',
        FRONTEND_URL: 'http://localhost:5173',
      };
      return map[key];
    }),
  };
  const appLoggerMock = {
    log: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
    logHttp: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    redisMock = {
      set: jest.fn().mockResolvedValue('OK'),
    };
    resMock = {
      cookie: jest.fn(),
    };
    mailServiceMock = {
      sendPasswordResetEmail: jest.fn().mockResolvedValue(undefined),
      assertPasswordResetConfiguredOrThrow: jest.fn(),
    };
    prismaServiceMock = {
      user: {
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      passwordResetToken: {
        create: jest.fn(),
        findUnique: jest.fn(),
        updateMany: jest.fn(),
      },
      refreshToken: {
        create: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      $transaction: jest.fn(async (callback: (tx: any) => Promise<unknown>) =>
        callback(prismaServiceMock),
      ),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: JwtService, useValue: jwtServiceMock },
        { provide: PrismaService, useValue: prismaServiceMock },
        { provide: ConfigService, useValue: configServiceMock },
        { provide: AppLoggerService, useValue: appLoggerMock },
        { provide: MailService, useValue: mailServiceMock },
        { provide: REDIS, useValue: redisMock },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('login', () => {
    it('should keep email/password login issuing the existing cookie session', async () => {
      const user = {
        id: 'user-1',
        email: 'test@example.com',
        passwordHash: 'hash',
        role: 'PASSAGER',
        isActive: true,
        isDriverMode: false,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        updatedAt: new Date('2026-01-01T00:00:00.000Z'),
        firstName: 'Test',
        lastName: 'User',
        profileImageUrl: null,
      };
      prismaServiceMock.user.findUnique.mockResolvedValue(user);
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);

      const result = await service.login(
        { email: ' TEST@example.com ', password: 'Password123!' },
        resMock as any,
      );

      expect(prismaServiceMock.user.findUnique).toHaveBeenCalledWith({
        where: { email: 'test@example.com' },
      });
      expect(jwtServiceMock.sign).toHaveBeenCalledWith(
        { sub: user.id, email: user.email, role: user.role },
        { expiresIn: '900s' },
      );
      expect(prismaServiceMock.refreshToken.create).toHaveBeenCalled();
      expect(resMock.cookie).toHaveBeenCalledWith(
        'access_token',
        'access-token',
        expect.objectContaining({ httpOnly: true }),
      );
      expect(result.user.email).toBe('test@example.com');
      expect(result.message).toBe('Connexion reussie');
    });
  });

  describe('validateGoogleUser', () => {
    it('should attach a Google login to an existing email without changing the password', async () => {
      const user = {
        id: 'user-1',
        email: 'student@example.com',
        passwordHash: 'existing-hash',
        role: 'PASSAGER',
        isActive: true,
        isDriverMode: false,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        updatedAt: new Date('2026-01-01T00:00:00.000Z'),
        firstName: 'Student',
        lastName: 'One',
        profileImageUrl: null,
      };
      prismaServiceMock.user.findUnique.mockResolvedValue(user);

      const result = await service.validateGoogleUser(
        {
          googleId: 'google-1',
          email: ' STUDENT@example.com ',
          firstName: 'Google',
          lastName: 'Name',
        },
        resMock as any,
      );

      expect(prismaServiceMock.user.create).not.toHaveBeenCalled();
      expect(prismaServiceMock.refreshToken.create).toHaveBeenCalled();
      expect(result.user.email).toBe('student@example.com');
    });
  });

  describe('logout', () => {
    it('should return success and clear cookies when tokens are missing', async () => {
      const req = { headers: {} } as any;

      const result = await service.logout(req, resMock as any, {} as any);

      expect(result.success).toBe(true);
      expect(result.message).toBe('Déconnecté');
      expect(jwtServiceMock.decode).not.toHaveBeenCalled();
      expect(redisMock.set).not.toHaveBeenCalled();
      expect(prismaServiceMock.refreshToken.updateMany).not.toHaveBeenCalled();
      expect(resMock.cookie).toHaveBeenCalledTimes(3);
    });

    it('should blacklist access token and revoke refresh token from cookie', async () => {
      const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
      jwtServiceMock.decode.mockReturnValue({ exp: 2000 });
      const req = {
        headers: {
          cookie: 'refresh_token=refresh-abc',
          authorization: 'Bearer token-abc',
        },
      } as any;

      const result = await service.logout(req, resMock as any, {} as any);

      expect(jwtServiceMock.decode).toHaveBeenCalledWith('token-abc');
      expect(redisMock.set).toHaveBeenCalledWith(
        'bl:jwt:token-abc',
        '1',
        'EX',
        1000,
      );
      expect(prismaServiceMock.refreshToken.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ revokedAt: null }),
          data: expect.objectContaining({ revokedAt: expect.any(Date) }),
        }),
      );
      expect(result.success).toBe(true);
      nowSpy.mockRestore();
    });

    it('should revoke tokens by deviceId when provided', async () => {
      const req = { headers: {} } as any;

      await service.logout(
        req,
        resMock as any,
        { deviceId: 'device-1' } as any,
      );

      expect(prismaServiceMock.refreshToken.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { deviceId: 'device-1', revokedAt: null },
          data: expect.objectContaining({ revokedAt: expect.any(Date) }),
        }),
      );
    });

    it('should not throw when redis blacklist write fails', async () => {
      jwtServiceMock.decode.mockReturnValue({ exp: 9999999999 });
      redisMock.set.mockRejectedValue(new Error('redis down'));
      const req = {
        headers: { authorization: 'Bearer token-err' },
      } as any;

      await expect(
        service.logout(req, resMock as any, {} as any),
      ).resolves.toMatchObject({
        success: true,
      });
    });
  });

  describe('password reset', () => {
    it('creates reset token and sends email for existing account', async () => {
      prismaServiceMock.user.findUnique.mockResolvedValue({ id: 'user-reset-1' });
      prismaServiceMock.passwordResetToken.create.mockResolvedValue({
        id: 'token-id-1',
      });
      (bcrypt.hash as jest.Mock).mockResolvedValue('hashed-reset-secret');

      const result = await service.requestPasswordReset('User@Example.com');

      expect(prismaServiceMock.user.findUnique).toHaveBeenCalledWith({
        where: { email: 'user@example.com' },
        select: { id: true },
      });
      expect(prismaServiceMock.passwordResetToken.create).toHaveBeenCalled();
      expect(mailServiceMock.sendPasswordResetEmail).toHaveBeenCalledWith(
        'user@example.com',
        expect.stringMatching(
          /^http:\/\/localhost:5173\/reset-password\?token=token-id-1\./,
        ),
      );
      expect(result.success).toBe(true);
      expect(result.message).toContain(
        'Si un compte existe pour cet email, un lien de reinitialisation a ete envoye',
      );
    });

    it('returns generic response for unknown account without visible error', async () => {
      prismaServiceMock.user.findUnique.mockResolvedValue(null);

      const result = await service.requestPasswordReset('nobody@example.com');

      expect(result).toEqual({
        success: true,
        message:
          'Si un compte existe pour cet email, un lien de reinitialisation a ete envoye',
      });
      expect(prismaServiceMock.passwordResetToken.create).not.toHaveBeenCalled();
      expect(mailServiceMock.sendPasswordResetEmail).not.toHaveBeenCalled();
    });

    it('fails explicitly in production when email provider is missing', async () => {
      mailServiceMock.assertPasswordResetConfiguredOrThrow.mockImplementation(
        () => {
          throw new InternalServerErrorException(
            'Service email non configure pour le reset password',
          );
        },
      );

      await expect(
        service.requestPasswordReset('known@example.com'),
      ).rejects.toThrow('Service email non configure pour le reset password');

      // Important: no account lookup -> no account enumeration signal.
      expect(prismaServiceMock.user.findUnique).not.toHaveBeenCalled();
    });

    it('keeps resetPassword functional with valid token and revokes refresh tokens', async () => {
      const future = new Date(Date.now() + 15 * 60 * 1000);
      prismaServiceMock.passwordResetToken.findUnique.mockResolvedValue({
        id: 'token-id-2',
        userId: 'user-2',
        tokenHash: 'stored-hash',
        expiresAt: future,
        usedAt: null,
      });
      prismaServiceMock.passwordResetToken.updateMany.mockResolvedValue({
        count: 1,
      });
      prismaServiceMock.user.update.mockResolvedValue({});
      prismaServiceMock.refreshToken.updateMany.mockResolvedValue({ count: 3 });
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);
      (bcrypt.hash as jest.Mock).mockResolvedValue('new-password-hash');

      const result = await service.resetPassword(
        'token-id-2.super-secret',
        'NewPassword123!',
      );

      expect(result).toEqual({
        success: true,
        message: 'Mot de passe reinitialise',
      });
      expect(prismaServiceMock.passwordResetToken.updateMany).toHaveBeenCalled();
      expect(prismaServiceMock.user.update).toHaveBeenCalledWith({
        where: { id: 'user-2' },
        data: { passwordHash: 'new-password-hash' },
      });
      expect(prismaServiceMock.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { userId: 'user-2', revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
    });

    it('keeps refusing an already used token', async () => {
      prismaServiceMock.passwordResetToken.findUnique.mockResolvedValue({
        id: 'token-id-used',
        userId: 'user-3',
        tokenHash: 'stored-hash',
        expiresAt: new Date(Date.now() + 60_000),
        usedAt: new Date(),
      });

      await expect(
        service.resetPassword('token-id-used.secret', 'NewPassword123!'),
      ).rejects.toThrow('Token de reinitialisation invalide');

      expect(prismaServiceMock.passwordResetToken.updateMany).not.toHaveBeenCalled();
      expect(prismaServiceMock.user.update).not.toHaveBeenCalled();
      expect(prismaServiceMock.refreshToken.updateMany).not.toHaveBeenCalled();
    });
  });
});

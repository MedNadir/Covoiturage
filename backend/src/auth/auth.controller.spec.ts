import { Test, TestingModule } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import {
  THROTTLER_LIMIT,
  THROTTLER_SKIP,
  THROTTLER_TTL,
} from '@nestjs/throttler/dist/throttler.constants';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AppLoggerService } from '../core/logger/app-logger.service';
import { LoginThrottlerGuard } from './login-throttler.guard';
import { ConfigService } from '@nestjs/config';

describe('AuthController', () => {
  let controller: AuthController;
  const expectedLoginIpLimit =
    (process.env.NODE_ENV ?? 'development') === 'production' ? 30 : 120;
  const expectedLoginIpTtlMs =
    (process.env.NODE_ENV ?? 'development') === 'production'
      ? 5 * 60_000
      : 2 * 60_000;

  const authServiceMock = {
    register: jest.fn(),
    login: jest.fn(),
    refresh: jest.fn(),
    logout: jest.fn(),
    validateGoogleUser: jest.fn(),
  };

  const loggerMock = {
    logHttp: jest.fn(),
    error: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      // ThrottlerModule importe pour resoudre THROTTLER:MODULE_OPTIONS
      // requis par LoginThrottlerGuard (UseGuards sur /auth/login).
      imports: [
        ThrottlerModule.forRoot({ throttlers: [{ ttl: 60_000, limit: 1000 }] }),
      ],
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: authServiceMock },
        { provide: AppLoggerService, useValue: loggerMock },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((_key: string, fallback?: string) => fallback),
          },
        },
      ],
    }).compile();

    controller = module.get<AuthController>(AuthController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('keeps login throttling guard and auth-specific limits active', () => {
    const loginHandler = AuthController.prototype.login;
    const guards = Reflect.getMetadata(GUARDS_METADATA, loginHandler) as
      | Array<new (...args: any[]) => unknown>
      | undefined;

    expect(guards).toBeDefined();
    expect(guards).toContain(LoginThrottlerGuard);
    expect(Reflect.getMetadata(`${THROTTLER_SKIP}default`, loginHandler)).toBe(
      true,
    );
    expect(Reflect.getMetadata(`${THROTTLER_LIMIT}auth`, loginHandler)).toBe(
      expectedLoginIpLimit,
    );
    expect(Reflect.getMetadata(`${THROTTLER_TTL}auth`, loginHandler)).toBe(
      expectedLoginIpTtlMs,
    );
  });

  describe('logout', () => {
    it('should delegate to authService.logout with req/res/dto', async () => {
      const dto = { deviceId: 'device-1' } as any;
      const req = {
        headers: { cookie: 'access_token=a; refresh_token=b' },
      } as any;
      const res = { cookie: jest.fn() } as any;
      const expected = {
        success: true,
        timestamp: new Date().toISOString(),
        message: 'Déconnecté',
      };
      authServiceMock.logout.mockResolvedValue(expected);

      const result = await controller.logout(req, res, dto);

      expect(authServiceMock.logout).toHaveBeenCalledWith(req, res, dto);
      expect(result).toEqual(expected);
    });
  });
});

import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ThrottlerException, ThrottlerStorageService } from '@nestjs/throttler';
import { LoginThrottlerGuard } from './login-throttler.guard';

function createHttpContext(req: Record<string, unknown>, res: { header: jest.Mock }): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => req,
      getResponse: () => res,
    }),
    getHandler: () => ({}) as any,
    getClass: () => class TestController {},
  } as unknown as ExecutionContext;
}

describe('LoginThrottlerGuard', () => {
  const previousNodeEnv = process.env.NODE_ENV;

  beforeEach(() => {
    process.env.NODE_ENV = 'test';
  });

  afterAll(() => {
    process.env.NODE_ENV = previousNodeEnv;
  });

  it('blocks after credential threshold for same IP + email', async () => {
    const guard = new LoginThrottlerGuard(
      {
        throttlers: [
          {
            name: 'auth',
            ttl: 120_000,
            limit: 120,
          },
        ],
      } as any,
      new ThrottlerStorageService(),
      new Reflector(),
    );
    await guard.onModuleInit();

    const req = {
      ip: '127.0.0.1',
      ips: [],
      headers: { 'user-agent': 'jest' },
      body: { email: 'user@example.com' },
    };
    const res = { header: jest.fn() };
    const context = createHttpContext(req, res);

    // Limite credential en test: 25 tentatives max par 2 minutes.
    for (let i = 0; i < 25; i += 1) {
      await expect(guard.canActivate(context)).resolves.toBe(true);
    }

    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      ThrottlerException,
    );
    expect(res.header).toHaveBeenCalledWith(
      'Retry-After-auth',
      expect.any(Number),
    );

    const retryAfterCall = res.header.mock.calls.find(
      (call) => call[0] === 'Retry-After-auth',
    );
    const retryAfterSeconds = retryAfterCall?.[1] as number;

    expect(retryAfterSeconds).toBeGreaterThan(0);
    expect(retryAfterSeconds).toBeLessThanOrEqual(120);
  });

  it('allows a few failed attempts without immediate lockout', async () => {
    const guard = new LoginThrottlerGuard(
      {
        throttlers: [
          {
            name: 'auth',
            ttl: 120_000,
            limit: 120,
          },
        ],
      } as any,
      new ThrottlerStorageService(),
      new Reflector(),
    );
    await guard.onModuleInit();

    const req = {
      ip: '127.0.0.2',
      ips: [],
      headers: { 'user-agent': 'jest' },
      body: { email: 'legit@example.com' },
    };
    const res = { header: jest.fn() };
    const context = createHttpContext(req, res);

    await expect(guard.canActivate(context)).resolves.toBe(true);
    await expect(guard.canActivate(context)).resolves.toBe(true);
    await expect(guard.canActivate(context)).resolves.toBe(true);
  });
});

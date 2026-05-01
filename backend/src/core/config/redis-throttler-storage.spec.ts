import { Logger } from '@nestjs/common';
import { RedisThrottlerStorage } from './redis-throttler-storage';

describe('RedisThrottlerStorage', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('uses redis mode when redis storage is available', async () => {
    const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const redis = {
      pttl: jest.fn().mockResolvedValue(-1),
      incr: jest.fn().mockResolvedValue(1),
      pexpire: jest.fn().mockResolvedValue(1),
      set: jest.fn().mockResolvedValue('OK'),
    } as any;

    const storage = new RedisThrottlerStorage(redis);

    const record = await storage.increment('k1', 60_000, 10, 60_000, 'default');

    expect(record.isBlocked).toBe(false);
    expect(storage.getMode()).toBe('redis');
    expect(storage.isFallbackActive()).toBe(false);
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('falls back to memory mode and warns when redis client is missing', async () => {
    const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();

    const storage = new RedisThrottlerStorage(undefined);

    const first = await storage.increment('k2', 60_000, 1, 60_000, 'default');
    const second = await storage.increment('k2', 60_000, 1, 60_000, 'default');

    expect(first.isBlocked).toBe(false);
    expect(second.isBlocked).toBe(true);
    expect(storage.getMode()).toBe('memory');
    expect(storage.isFallbackActive()).toBe(true);
    expect(warnSpy).toHaveBeenCalledWith(
      'Redis throttler unavailable, falling back to memory storage. reason=redis_unavailable',
    );
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });

  it('falls back to memory mode and warns when redis errors at runtime', async () => {
    const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const redis = {
      pttl: jest.fn().mockRejectedValue(new Error('redis down')),
      incr: jest.fn(),
      pexpire: jest.fn(),
      set: jest.fn(),
    } as any;

    const storage = new RedisThrottlerStorage(redis);

    const record = await storage.increment('k3', 60_000, 1, 60_000, 'default');

    expect(record.isBlocked).toBe(false);
    expect(storage.getMode()).toBe('memory');
    expect(storage.isFallbackActive()).toBe(true);
    expect(warnSpy).toHaveBeenCalledWith(
      'Redis throttler unavailable, falling back to memory storage. reason=redis_error',
    );
  });
});
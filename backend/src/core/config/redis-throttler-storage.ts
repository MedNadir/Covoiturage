import type { Redis } from 'ioredis';
import type { ThrottlerStorage } from '@nestjs/throttler';
import type { ThrottlerStorageRecord } from '@nestjs/throttler/dist/throttler-storage-record.interface';
import { Logger } from '@nestjs/common';

export type ThrottlerStorageMode = 'redis' | 'memory';

type FallbackReason = 'redis_unavailable' | 'redis_error';

type RedisThrottlerStorageOptions = {
  onFallback?: (reason: FallbackReason) => void;
};

const LOGGER = new Logger('RedisThrottlerStorage');

/**
 * Storage Redis pour @nestjs/throttler v6.
 *
 * Pourquoi : le storage par defaut est in-memory => en multi-instance
 * (PM2 cluster, k8s) chaque instance a ses propres compteurs et les
 * limites annoncees ne sont pas respectees globalement.
 *
 * On reutilise le client ioredis deja present dans la stack (pas de
 * nouvelle dependance). Si Redis n'est pas disponible (ex: tests),
 * fallback vers un Map en memoire.
 */
export class RedisThrottlerStorage implements ThrottlerStorage {
  private readonly memoryStore = new Map<
    string,
    { totalHits: number; expiresAt: number; blockExpiresAt: number }
  >();
  private mode: ThrottlerStorageMode;
  private fallbackReason: FallbackReason | null;
  private fallbackWarningSent = false;

  constructor(
    private readonly redis: Redis | undefined,
    private readonly options: RedisThrottlerStorageOptions = {},
  ) {
    if (redis) {
      this.mode = 'redis';
      this.fallbackReason = null;
    } else {
      this.mode = 'memory';
      this.fallbackReason = 'redis_unavailable';
      this.emitFallbackWarning('redis_unavailable');
    }
  }

  isFallbackActive(): boolean {
    return this.mode === 'memory';
  }

  getMode(): ThrottlerStorageMode {
    return this.mode;
  }

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): Promise<ThrottlerStorageRecord> {
    if (!this.redis) {
      this.markFallback('redis_unavailable');
      return this.incrementMemory(key, ttl, limit, blockDuration);
    }

    const ttlSec = Math.max(1, Math.ceil(ttl / 1_000));
    const blockKey = `throttler:block:${throttlerName}:${key}`;
    const counterKey = `throttler:hits:${throttlerName}:${key}`;

    try {
      const blockTtlMs = await this.redis.pttl(blockKey);
      if (blockTtlMs > 0) {
        this.markRedisHealthy();
        return {
          totalHits: limit + 1,
          timeToExpire: Math.ceil(blockTtlMs / 1_000),
          isBlocked: true,
          timeToBlockExpire: Math.ceil(blockTtlMs / 1_000),
        };
      }

      const totalHits = await this.redis.incr(counterKey);
      let timeToExpireMs = await this.redis.pttl(counterKey);
      if (timeToExpireMs < 0) {
        await this.redis.pexpire(counterKey, ttl);
        timeToExpireMs = ttl;
      }

      let isBlocked = false;
      let timeToBlockExpireMs = 0;
      if (totalHits > limit) {
        const block = blockDuration > 0 ? blockDuration : ttl;
        await this.redis.set(blockKey, '1', 'PX', block);
        isBlocked = true;
        timeToBlockExpireMs = Math.ceil(block / 1_000);
      }
      this.markRedisHealthy();

      return {
        totalHits,
        timeToExpire: Math.max(1, Math.ceil(timeToExpireMs / 1_000)),
        isBlocked,
        timeToBlockExpire: timeToBlockExpireMs,
      };
    } catch {
      // Redis indisponible : on degrade vers memoire pour ne pas casser le
      // service. Les compteurs ne seront pas partages entre instances mais
      // au moins une protection locale subsiste.
      this.markFallback('redis_error');
      return this.incrementMemory(key, ttl, limit, blockDuration);
    }
  }

  private incrementMemory(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
  ): ThrottlerStorageRecord {
    const now = Date.now();
    const record = this.memoryStore.get(key);

    if (record && record.blockExpiresAt > now) {
      return {
        totalHits: limit + 1,
        timeToExpire: Math.ceil((record.blockExpiresAt - now) / 1_000),
        isBlocked: true,
        timeToBlockExpire: Math.ceil((record.blockExpiresAt - now) / 1_000),
      };
    }

    if (!record || record.expiresAt <= now) {
      const fresh = {
        totalHits: 1,
        expiresAt: now + ttl,
        blockExpiresAt: 0,
      };
      this.memoryStore.set(key, fresh);
      return {
        totalHits: 1,
        timeToExpire: Math.ceil(ttl / 1_000),
        isBlocked: false,
        timeToBlockExpire: 0,
      };
    }

    record.totalHits += 1;
    let isBlocked = false;
    let timeToBlockExpireMs = 0;
    if (record.totalHits > limit) {
      const block = blockDuration > 0 ? blockDuration : ttl;
      record.blockExpiresAt = now + block;
      isBlocked = true;
      timeToBlockExpireMs = block;
    }

    return {
      totalHits: record.totalHits,
      timeToExpire: Math.max(1, Math.ceil((record.expiresAt - now) / 1_000)),
      isBlocked,
      timeToBlockExpire: Math.ceil(timeToBlockExpireMs / 1_000),
    };
  }

  private markFallback(reason: FallbackReason): void {
    this.mode = 'memory';
    this.fallbackReason = reason;
    this.emitFallbackWarning(reason);
    this.options.onFallback?.(reason);
  }

  private markRedisHealthy(): void {
    this.mode = 'redis';
    this.fallbackReason = null;
    this.fallbackWarningSent = false;
  }

  private emitFallbackWarning(reason: FallbackReason): void {
    if (this.fallbackWarningSent) {
      return;
    }

    this.fallbackWarningSent = true;
    LOGGER.warn(
      `Redis throttler unavailable, falling back to memory storage. reason=${reason}`,
    );
  }
}

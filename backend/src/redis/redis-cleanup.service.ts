import { Inject, Injectable, OnModuleDestroy, Optional } from '@nestjs/common';
import type Redis from 'ioredis';

const REDIS_TOKEN = 'REDIS_CLIENT';

@Injectable()
export class RedisCleanupService implements OnModuleDestroy {
  constructor(
    @Optional() @Inject(REDIS_TOKEN) private readonly client?: Redis,
  ) {}

  async onModuleDestroy() {
    try {
      if (this.client) {
        await this.client.quit();
      }
    } catch (err) {
      try {
        if (this.client) await this.client.disconnect();
      } catch (_) {
        // best-effort
      }
    }
  }
}

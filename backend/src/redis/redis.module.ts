import { Global, Logger, Module } from '@nestjs/common';
import Redis from 'ioredis';
import { RedisCleanupService } from './redis-cleanup.service';

export const REDIS = 'REDIS_CLIENT';
const LOGGER = new Logger('RedisModule');

@Global()
@Module({
  providers: [
    {
      provide: REDIS,
      useFactory: async (): Promise<Redis | undefined> => {
        const nodeEnv = process.env.NODE_ENV ?? 'development';

        if (nodeEnv === 'test') {
          return undefined;
        }

        const client = new Redis({
          host: process.env.REDIS_HOST ?? 'localhost',
          port: Number(process.env.REDIS_PORT ?? 6379),
          lazyConnect: true,
          connectTimeout: 300,
          maxRetriesPerRequest: 0,
          enableOfflineQueue: false,
          retryStrategy: () => null,
        });
        client.on('error', () => undefined);

        try {
          await client.connect();
          await Promise.race([
            client.ping(),
            new Promise((_, reject) =>
              setTimeout(() => reject(new Error('redis_ping_timeout')), 300),
            ),
          ]);
          return client;
        } catch {
          if (nodeEnv === 'production') {
            LOGGER.error(
              'Redis unavailable at startup (production). Auth blacklist checks will fail closed.',
            );
          } else {
            LOGGER.warn(
              `Redis unavailable at startup (env=${nodeEnv}). Local fallback remains enabled.`,
            );
          }
          client.disconnect();
          return undefined;
        }
      },
    },
    RedisCleanupService,
  ],
  exports: [REDIS],
})
export class RedisModule {}

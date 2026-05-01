import { Logger, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import IORedis from 'ioredis';
import { appConfig } from './configuration';
import { envValidationSchema } from './env.validation';
import { RedisThrottlerStorage } from './redis-throttler-storage';

let throttlerStorageRef: RedisThrottlerStorage | null = null;
const LOGGER = new Logger('CoreConfigModule');

function isEnabled(value: string | boolean | undefined): boolean {
  if (typeof value === 'boolean') {
    return value;
  }
  const normalized = (value ?? '').trim().toLowerCase();
  return normalized === 'true' || normalized === '1';
}

export function getThrottlerStorageRef(): RedisThrottlerStorage | null {
  return throttlerStorageRef;
}

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [appConfig],
      validationSchema: envValidationSchema,
      validationOptions: {
        abortEarly: false,
        // Les environnements d'execution injectent beaucoup de variables systeme.
        // On valide strictement les cles critiques du schema sans bloquer ces cles externes.
        allowUnknown: true,
      },
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: async (configService: ConfigService) => {
        const toMs = (seconds: number) => seconds * 1000;
        const nodeEnv = configService.get<string>('NODE_ENV', 'development');
        const isTest = nodeEnv === 'test';
        const isProd = nodeEnv === 'production';
        const throttlerRedisRequired =
          isEnabled(
            configService.get<string | boolean>(
              'THROTTLER_REDIS_REQUIRED',
              false,
            ),
          ) || isProd;

        // Storage Redis pour rendre le Throttler coherent en multi-instance.
        // En NODE_ENV=test on n'instancie pas Redis : RedisThrottlerStorage
        // basculera automatiquement sur le fallback memoire.
        let redisClient = isTest
          ? undefined
          : new IORedis({
              host: configService.get<string>('REDIS_HOST', 'localhost'),
              port: configService.get<number>('REDIS_PORT', 6379),
              password: configService.get<string>('REDIS_PASSWORD') || undefined,
              tls: configService.get<boolean>('REDIS_TLS', false) ? {} : undefined,
              lazyConnect: true,
              maxRetriesPerRequest: 1,
              enableOfflineQueue: false,
              retryStrategy: (times) => Math.min(times * 200, 2_000),
            });

        if (redisClient && redisClient.status === 'wait') {
          redisClient.on('error', () => undefined);

          try {
            await redisClient.connect();
            await Promise.race([
              redisClient.ping(),
              new Promise<never>((_, reject) =>
                setTimeout(
                  () => reject(new Error('throttler_redis_ping_timeout')),
                  500,
                ),
              ),
            ]);
          } catch (error) {
            const reason = (error as Error).message;
            redisClient.disconnect();

            if (throttlerRedisRequired) {
              throw new Error(
                `THROTTLER_REDIS_REQUIRED=true but Redis is unavailable: ${reason}`,
              );
            }

            if (!isTest) {
              LOGGER.warn(
                `Redis unavailable for throttler, fallback to memory storage (env=${nodeEnv}, reason=${reason})`,
              );
            }
            redisClient = undefined;
          }
        }

        const storage = new RedisThrottlerStorage(redisClient, {
          onFallback: () => {
            if (!isProd) {
              LOGGER.warn(
                `Throttler is using in-memory fallback storage (env=${nodeEnv}).`,
              );
            }
          },
        });
        throttlerStorageRef = storage;

        return {
          storage,
          errorMessage: (_context, detail) => {
            const retryAfterSeconds = Math.max(1, detail.timeToBlockExpire);
            return `Trop de requetes. Reessayez dans ${retryAfterSeconds}s.`;
          },
          throttlers: [
            {
              name: 'default',
              ttl: toMs(
                configService.get<number>('THROTTLE_DEFAULT_TTL_SEC', 60),
              ),
              limit: configService.get<number>('THROTTLE_DEFAULT_LIMIT', 300),
            },
            {
              name: 'auth',
              ttl: toMs(configService.get<number>('THROTTLE_AUTH_TTL_SEC', 60)),
              limit: configService.get<number>('THROTTLE_AUTH_LIMIT', 10),
            },
            {
              name: 'geocoding',
              ttl: toMs(
                configService.get<number>('THROTTLE_GEOCODING_TTL_SEC', 60),
              ),
              limit: configService.get<number>('THROTTLE_GEOCODING_LIMIT', 60),
            },
            {
              name: 'webhook',
              ttl: toMs(
                configService.get<number>('THROTTLE_WEBHOOK_TTL_SEC', 60),
              ),
              limit: configService.get<number>('THROTTLE_WEBHOOK_LIMIT', 30),
            },
          ],
        };
      },
    }),
  ],
})
export class CoreConfigModule {}

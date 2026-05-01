import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';

import { AppController } from './app.controller';
import { AppService } from './app.service';
import { UsersModule } from './users/users.module';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { CoreModule } from './core/core.module';
import { HealthModule } from './health/health.module';
import { RedisModule } from './redis/redis.module';
import { TripModule } from './trip/trip.module';
import { ReservationModule } from './reservation/reservation.module';
import { GeocodingModule } from './geocoding/geocoding.module';
import { PaymentModule } from './payment/payment.module';
import { MetricsModule } from './metrics/metrics.module';
import { PaymentRecoveryModule } from './payment-recovery/payment-recovery.module';
import { RealtimeModule } from './realtime/realtime.module';
import { StripeModule } from './stripe/stripe.module';
import { MessagesModule } from './messages/messages.module';
import { AdminModule } from './admin/admin.module';
import { RequestContextMiddleware } from './core/request-context/request-context.middleware';

@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const redisHost = configService.get<string>('REDIS_HOST', 'localhost');
        const redisPort = configService.get<number>('REDIS_PORT', 6379);
        const redisPassword = configService.get<string>('REDIS_PASSWORD');
        const redisTls = configService.get<boolean>('REDIS_TLS', false);

        return {
          connection: {
            host: redisHost,
            port: redisPort,
            ...(redisPassword ? { password: redisPassword } : {}),
            ...(redisTls ? { tls: {} } : {}),
          },
        };
      },
    }),
    ScheduleModule.forRoot(),

    StripeModule,
    MetricsModule,
    CoreModule,
    PrismaModule,
    RedisModule,
    AuthModule,
    UsersModule,
    HealthModule,
    TripModule,
    ReservationModule,
    MessagesModule,
    AdminModule,
    GeocodingModule,
    PaymentModule,
    PaymentRecoveryModule,
    RealtimeModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestContextMiddleware).forRoutes('*');
  }
}

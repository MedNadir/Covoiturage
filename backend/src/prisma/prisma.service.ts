import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { AppLoggerService } from '../core/logger/app-logger.service';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  constructor(private readonly logger: AppLoggerService) {
    const enableQueryLog = process.env.PRISMA_LOG_QUERY === 'true';

    const baseLog = [
      { emit: 'event', level: 'warn' },
      { emit: 'event', level: 'error' },
    ] as unknown as Prisma.LogDefinition[];

    const log = [
      ...baseLog,
      ...(enableQueryLog
        ? ([
            { emit: 'event', level: 'query' },
          ] as unknown as Prisma.LogDefinition[])
        : []),
    ] as unknown as Prisma.LogDefinition[];

    const url = process.env.DATABASE_URL;
    if (!url) {
      console.warn(
        '[PrismaService] WARNING: process.env.DATABASE_URL is not set',
      );
    }

    super({ log, datasources: { db: { url } } });

    // Create a locally-typed PrismaClient that includes explicit $on overloads
    type PrismaClientWithLog = PrismaClient & {
      $on<V extends 'query' | 'warn' | 'error'>(
        event: V,
        callback: (
          e: V extends 'query' ? Prisma.QueryEvent : Prisma.LogEvent,
        ) => void,
      ): void;
    };
    const prisma = this as unknown as PrismaClientWithLog;

    if (enableQueryLog) {
      // cast to any to avoid TS errors when project prisma types differ from runtime
      (prisma as any).$on('query', (event: unknown) => {
        const e = event as Record<string, unknown> | null;
        const duration =
          typeof e?.duration === 'number' ? e.duration : undefined;
        const target = typeof e?.target === 'string' ? e.target : undefined;
        const query = typeof e?.query === 'string' ? e.query : undefined;

        this.logger.log(
          JSON.stringify({
            event: 'prisma_query',
            durationMs: duration,
            target,
            query,
          }),
          PrismaService.name,
        );
      });
    }

    (prisma as any).$on('warn', (event: unknown) => {
      const e = event as Record<string, unknown> | null;
      const message = typeof e?.message === 'string' ? e.message : undefined;

      this.logger.warn(
        JSON.stringify({ event: 'prisma_warn', message }),
        PrismaService.name,
      );
    });

    (prisma as any).$on('error', (event: unknown) => {
      const e = event as Record<string, unknown> | null;
      const message = typeof e?.message === 'string' ? e.message : String(e);

      this.logger.error('prisma_error', message, PrismaService.name);
    });
  }

  async onModuleInit() {
    try {
      await this.$connect();
      this.logger.log('prisma_connected', PrismaService.name);
    } catch (error) {
      this.logger.error(
        'prisma_connection_failed',
        (error as Error)?.stack,
        PrismaService.name,
      );
      throw error;
    }
  }

  async onModuleDestroy() {
    await this.$disconnect();
    this.logger.log('prisma_disconnected', PrismaService.name);
  }
}

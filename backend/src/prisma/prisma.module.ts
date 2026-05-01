import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';
import { AppLoggerService } from '../core/logger/app-logger.service';

@Global()
@Module({
  providers: [PrismaService, AppLoggerService],
  exports: [PrismaService],
})
export class PrismaModule {}

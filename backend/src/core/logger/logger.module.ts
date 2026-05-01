import { Module } from '@nestjs/common';
import { AppLoggerService } from './app-logger.service';
import { RequestContextService } from '../request-context/request-context.service';

@Module({
  providers: [RequestContextService, AppLoggerService],
  exports: [RequestContextService, AppLoggerService],
})
export class AppLoggerModule {}

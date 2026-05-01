import { Controller, Get } from '@nestjs/common';
import { Public } from '../common/decorators/public.decorator';
import { getThrottlerStorageRef } from '../core/config/config.module';

@Controller('health')
export class HealthController {
  @Public()
  @Get()
  getHealth() {
    const throttlerStorage = getThrottlerStorageRef();
    const throttlerMode = throttlerStorage?.getMode() ?? 'unknown';
    const isFallbackActive = throttlerStorage?.isFallbackActive() ?? false;

    return {
      status: isFallbackActive ? 'degraded' : 'ok',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      throttlerStorage: {
        mode: throttlerMode,
        fallbackActive: isFallbackActive,
      },
    };
  }
}

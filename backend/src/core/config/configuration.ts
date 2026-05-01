import { registerAs } from '@nestjs/config';

export const appConfig = registerAs('app', () => ({
  env: process.env.NODE_ENV ?? 'development',
  port: parseInt(process.env.PORT ?? '3000', 10),
  requestTimeoutMs: parseInt(process.env.REQUEST_TIMEOUT_MS ?? '15000', 10),
  responseWrap: process.env.RESPONSE_WRAP === 'true',
  csrfEnabled: (process.env.CSRF_ENABLED ?? 'true').toLowerCase() === 'true',
  corsOrigin: process.env.CORS_ORIGIN ?? '',
}));

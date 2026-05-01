import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { timingSafeEqual } from 'crypto';
import type { Request, Response } from 'express';
import * as express from 'express';
import * as fs from 'fs';
import helmet from 'helmet';
import * as path from 'path';
import { AppModule } from './app.module';
import { AppLoggerService } from './core/logger/app-logger.service';

const API_PREFIX =  'api/v1';
const CSRF_COOKIE = 'csrf_token';
const ACCESS_COOKIE = 'access_token';
const REFRESH_COOKIE = 'refresh_token';

function readCookie(
  cookieHeader: string | undefined,
  name: string,
): string | null {
  if (!cookieHeader) return null;
  const pairs = cookieHeader.split(';');

  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx < 0) continue;
    const key = pair.slice(0, idx).trim();
    if (key !== name) continue;
    return decodeURIComponent(pair.slice(idx + 1).trim());
  }

  return null;
}

function safeEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  if (leftBuffer.length !== rightBuffer.length) {
    return false;
  }
  return timingSafeEqual(leftBuffer, rightBuffer);
}

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { rawBody: true });
  const configService = app.get(ConfigService);

  app.enableShutdownHooks();
  app.useLogger(app.get(AppLoggerService));
  app.setGlobalPrefix(API_PREFIX, { exclude: ['metrics'] });

  // Swagger / OpenAPI: documentation et generation de types frontend.
  // Mode dump: SWAGGER_DUMP=1 ecrit openapi.json puis sort.
  const swaggerConfig = new DocumentBuilder()
    .setTitle('Covoiturage API')
    .setVersion('1.0')
    .addBearerAuth()
    .addCookieAuth('access_token')
    .build();
  const swaggerDoc = SwaggerModule.createDocument(app, swaggerConfig);
  if (process.env.SWAGGER_DUMP === '1') {
    fs.writeFileSync(
      path.join(process.cwd(), 'openapi.json'),
      JSON.stringify(swaggerDoc, null, 2),
    );
    await app.close();
    return;
  }
  SwaggerModule.setup(`${API_PREFIX}/docs`, app, swaggerDoc);

  // Serve static uploads
  const uploadsPath = path.join(process.cwd(), 'uploads');
  app.use('/uploads', express.static(uploadsPath));

  const nodeEnv = configService.get<string>('NODE_ENV') ?? 'development';
  const isProd = nodeEnv === 'production';
  app.use(
    helmet({
      // CSP minimale compatible Stripe Elements + 3DS et Mapbox via proxy backend.
      // Desactivee en dev pour ne pas bloquer Vite HMR.
      contentSecurityPolicy: isProd
        ? {
            useDefaults: true,
            directives: {
              'default-src': ["'self'"],
              'script-src': ["'self'", 'https://js.stripe.com'],
              'frame-src': [
                'https://js.stripe.com',
                'https://hooks.stripe.com',
              ],
              'connect-src': ["'self'", 'https://api.stripe.com'],
              'img-src': ["'self'", 'data:', 'blob:'],
              'style-src': ["'self'", "'unsafe-inline'"],
            },
          }
        : false,
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );

  const corsOrigins = configService.get<string>('CORS_ORIGIN') ?? '';
  const allowedOrigins = corsOrigins
    .split(',')
    .map((origin) => origin.trim().replace(/\/$/, '').toLowerCase())
    .filter(Boolean);

  const devOriginPatterns = [
    /^http:\/\/localhost:\d+$/i,
    /^http:\/\/127\.0\.0\.1:\d+$/i,
  ];

  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      if (!origin) {
        callback(null, true);
        return;
      }

      const normalizedOrigin = origin.replace(/\/$/, '').toLowerCase();
      if (allowedOrigins.includes(normalizedOrigin)) {
        callback(null, true);
        return;
      }

      if (
        !isProd &&
        devOriginPatterns.some((pattern) => pattern.test(normalizedOrigin))
      ) {
        callback(null, true);
        return;
      }

      callback(new Error('CORS blocked by server'));
    },
    credentials: true,
    exposedHeaders: [
      'Retry-After',
      'Retry-After-auth',
      'X-RateLimit-Limit',
      'X-RateLimit-Remaining',
      'X-RateLimit-Reset',
      'X-Request-ID',
    ],
  });

  const forbidNonWhitelisted =
    String(
      configService.get<string>('FORBID_NON_WHITELISTED') ?? 'true',
    ).toLowerCase() === 'true';

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted,
      transform: true,
    }),
  );

  // ThrottlerGuard est active globalement via APP_GUARD dans CoreModule.

  const csrfEnabled = configService.get<boolean>('CSRF_ENABLED', true);
  const csrfExemptPaths = new Set([
    `/${API_PREFIX}/payments/webhook`,
  ]);

  app.use((req: Request, res: Response, next: () => void) => {
    if (!csrfEnabled) {
      next();
      return;
    }

    const method = req.method.toUpperCase();
    if (['GET', 'HEAD', 'OPTIONS'].includes(method)) {
      next();
      return;
    }

    if (csrfExemptPaths.has(req.path)) {
      next();
      return;
    }

    const hasSessionCookie =
      Boolean(readCookie(req.headers.cookie, ACCESS_COOKIE)) ||
      Boolean(readCookie(req.headers.cookie, REFRESH_COOKIE));
    if (!hasSessionCookie) {
      next();
      return;
    }

    const csrfCookie = readCookie(req.headers.cookie, CSRF_COOKIE);
    const csrfHeader =
      typeof req.headers['x-csrf-token'] === 'string'
        ? req.headers['x-csrf-token'].trim()
        : '';

    if (!csrfCookie || !csrfHeader || !safeEqual(csrfCookie, csrfHeader)) {
      res.status(403).json({
        statusCode: 403,
        message: 'CSRF token invalide ou manquant',
        error: 'Forbidden',
        timestamp: new Date().toISOString(),
        path: req.url,
      });
      return;
    }

    next();
  });

  const port =
    configService.get<number>('app.port') ??
    configService.get<number>('PORT') ??
    3000;

  await app.listen(port,'0.0.0.0');
}

void bootstrap();

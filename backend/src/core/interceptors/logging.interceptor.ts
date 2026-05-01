import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { AppLoggerService } from '../logger/app-logger.service';
import { MetricsService } from '../../metrics/metrics.service';
import { RequestContextService } from '../request-context/request-context.service';

const REDACTED = '[REDACTED]';
const SENSITIVE_KEYS = [
  'password',
  'newpassword',
  'token',
  'authorization',
  'cookie',
  'paymentmethodid',
  'clientsecret',
  'stripesignature',
] as const;

const SENSITIVE_KEY_SET = new Set<string>(SENSITIVE_KEYS);

function normalizeKey(key: string): string {
  return key.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
}

function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEY_SET.has(normalizeKey(key));
}

function sanitizeValue(value: unknown): unknown {
  if (value === null || value === undefined) {
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item));
  }

  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const sanitized: Record<string, unknown> = {};

    for (const [key, raw] of Object.entries(record)) {
      if (isSensitiveKey(key)) {
        sanitized[key] = REDACTED;
      } else {
        sanitized[key] = sanitizeValue(raw);
      }
    }

    return sanitized;
  }

  if (typeof value === 'string') {
    if (/^Bearer\s+/i.test(value)) {
      return REDACTED;
    }

    if (/\b(access_token|refresh_token|csrf_token)=/i.test(value)) {
      return REDACTED;
    }
  }

  return value;
}

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  constructor(
    private readonly logger: AppLoggerService,
    private readonly metricsService: MetricsService,
    private readonly requestContext: RequestContextService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const request = http.getRequest<Request & { requestId?: string }>();
    const response = http.getResponse<Response>();
    const headers = request.headers as Record<
      string,
      string | string[] | undefined
    >;
    const requestId = request.requestId ?? this.requestContext.getRequestId();

    const method =
      (request as unknown as { method?: string }).method ?? 'UNKNOWN';
    const path =
      (request as unknown as { originalUrl?: string }).originalUrl ||
      (request as unknown as { url?: string }).url ||
      'UNKNOWN';

    const start = Date.now();

    // Log incoming request (sanitized)
    try {
      this.logger.logHttp({
        event: 'request_received',
        method,
        path,
        requestId,
        headers: {
          // only include a few headers to avoid noise
          origin: sanitizeValue(headers['origin']),
          referer: sanitizeValue(headers['referer']),
          'user-agent': sanitizeValue(headers['user-agent']),
        },
        body: sanitizeValue((request as any).body),
      });
    } catch (e) {
      // best effort
      this.logger.warn(
        'Failed to log incoming request: ' + (e as Error).message,
      );
    }

    return next.handle().pipe(
      tap({
        next: (result) => {
          const statusCode =
            (response as unknown as { statusCode?: number }).statusCode ?? 200;

          // Log success response summary
          this.logger.logHttp({
            event: 'request_completed',
            method,
            path,
            statusCode,
            durationMs: Date.now() - start,
            requestId,
            // avoid printing entire response to keep logs small
            response:
              typeof result === 'object'
                ? { type: result?.constructor?.name ?? 'Object' }
                : String(result),
          });

          this.logger.logHttp({
            event: 'metric_http_request',
            method,
            path,
            statusCode,
            durationMs: Date.now() - start,
            requestId,
            isError: statusCode >= 400,
          });

          this.metricsService.observeHttpRequest(
            method,
            path,
            statusCode,
            Date.now() - start,
          );
        },
        error: (err) => {
          const statusCode =
            (response as unknown as { statusCode?: number }).statusCode ?? 500;
          const rawTrace =
            typeof err === 'object' && err.stack ? err.stack : String(err);
          const sanitizedTrace = String(sanitizeValue(rawTrace));
          const sanitizedErrorMessage = String(
            sanitizeValue(err?.message ?? String(err)),
          );

          this.logger.error(
            'request_failed',
            sanitizedTrace,
            LoggingInterceptor.name,
          );
          this.logger.logHttp({
            event: 'request_failed',
            method,
            path,
            statusCode,
            durationMs: Date.now() - start,
            requestId,
            error: sanitizedErrorMessage,
          });

          this.logger.logHttp({
            event: 'metric_http_request',
            method,
            path,
            statusCode,
            durationMs: Date.now() - start,
            requestId,
            isError: true,
          });

          this.metricsService.observeHttpRequest(
            method,
            path,
            statusCode,
            Date.now() - start,
          );
        },
      }),
    );
  }
}

import { ConsoleLogger, Injectable } from '@nestjs/common';
import { RequestContextService } from '../request-context/request-context.service';

type LogMeta = Record<string, unknown> | undefined;

type Level = 'log' | 'warn' | 'error' | 'debug' | 'trace';

@Injectable()
export class AppLoggerService extends ConsoleLogger {
  private readonly isProd = process.env.NODE_ENV === 'production';
  constructor(private readonly requestContext?: RequestContextService) {
    super();
  }

  logHttp(meta: Record<string, unknown>): void {
    this.log(this.format('log', 'http', meta));
  }

  // Respecter les signatures du ConsoleLogger
  log(message: string, context?: string): void {
    super.log(this.format('log', message, undefined), context);
  }

  warn(message: string, context?: string): void {
    super.warn(this.format('warn', message, undefined), context);
  }

  error(message: string, trace?: string, context?: string): void {
    super.error(this.format('error', message, { trace }), context);
  }

  debug(message: string, context?: string): void {
    super.debug(this.format('debug', message, undefined), context);
  }

  private format(level: Level, message: unknown, meta?: LogMeta): string {
    const requestId = this.requestContext?.getRequestId();
    const mergedMeta = {
      ...(meta ?? {}),
      ...(requestId ? { requestId } : {}),
    };
    const hasMeta = Object.keys(mergedMeta).length > 0;

    const base = {
      level,
      message: typeof message === 'string' ? message : JSON.stringify(message),
      timestamp: new Date().toISOString(),
      ...(hasMeta ? mergedMeta : {}),
    };

    if (this.isProd) {
      return JSON.stringify(base);
    }

    const label = level.toUpperCase();
    const coloredLabel = this.colorizeLevel(level, label);
    const metaSuffix = hasMeta ? ` ${JSON.stringify(mergedMeta)}` : '';

    return `${coloredLabel} ${base.message}${metaSuffix}`;
  }

  private colorizeLevel(level: Level, text: string): string {
    // ANSI colors for readable console output
    const colors: Record<Level, string> = {
      log: '\u001b[36m', // cyan
      warn: '\u001b[33m', // yellow
      error: '\u001b[31m', // red
      debug: '\u001b[35m', // magenta
      trace: '\u001b[32m', // green
    };
    const reset = '\u001b[0m';
    const c = colors[level] ?? '\u001b[36m';
    return `${c}${text}${reset}`;
  }
}

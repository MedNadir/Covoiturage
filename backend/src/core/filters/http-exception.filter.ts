import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { AppErrorCode, type AppErrorCodeValue } from '../../common/errors/app-error-codes';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request & { requestId?: string }>();

    const isHttpException = exception instanceof HttpException;
    const status = isHttpException
      ? exception.getStatus()
      : HttpStatus.INTERNAL_SERVER_ERROR;

    const errorResponse = isHttpException
      ? exception.getResponse()
      : { message: 'Internal server error' };

    let message = 'Error';
    let error = 'Error';
    let code: AppErrorCodeValue = this.getFallbackErrorCode(status);
    let errors: string[] | undefined;
    const retryAfterSeconds = this.resolveRetryAfterSeconds(response, status);

    if (typeof errorResponse === 'string') {
      message = errorResponse;
    }

    if (typeof errorResponse === 'object' && errorResponse !== null) {
      const responseObj = errorResponse as Record<string, unknown>;
      if (typeof responseObj.message === 'string') {
        message = responseObj.message;
      } else if (Array.isArray(responseObj.message)) {
        errors = responseObj.message.map(String);
        message = errors.join(', ');
      }
      if (typeof responseObj.error === 'string') {
        error = responseObj.error;
      }
      if (typeof responseObj.code === 'string' && responseObj.code.trim()) {
        code = responseObj.code as AppErrorCodeValue;
      }
    }

    response.status(status).json({
      statusCode: status,
      code,
      message,
      error,
      errors,
      retryAfterSeconds,
      timestamp: new Date().toISOString(),
      path: request.url,
      requestId: request.requestId,
    });
  }

  private getFallbackErrorCode(status: number): AppErrorCodeValue {
    // Mappings generiques uniquement. Les controllers/services qui veulent un
    // code metier precis doivent le poser explicitement via AppException
    // (ex: RESERVATION_NOT_FOUND, RESERVATION_NOT_PAYABLE, PAYMENT_FAILED).
    // On evite ici de plaquer un code metier sur 404/409 venant de routes
    // non-reservation (ex: /users/:id) qui devenaient faussement
    // "RESERVATION_NOT_FOUND".
    if (status === HttpStatus.TOO_MANY_REQUESTS) return AppErrorCode.RATE_LIMITED;
    if (status === HttpStatus.BAD_REQUEST) return AppErrorCode.VALIDATION_ERROR;
    return AppErrorCode.INTERNAL_ERROR;
  }

  private resolveRetryAfterSeconds(
    response: Response,
    status: number,
  ): number | undefined {
    if (status !== HttpStatus.TOO_MANY_REQUESTS) {
      return undefined;
    }

    const rawRetryAfter =
      response.getHeader('Retry-After') ?? response.getHeader('Retry-After-auth');
    const retryAfterSeconds = Number.parseInt(String(rawRetryAfter ?? ''), 10);
    if (!Number.isFinite(retryAfterSeconds) || retryAfterSeconds <= 0) {
      return undefined;
    }

    return retryAfterSeconds;
  }
}

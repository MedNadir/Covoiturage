import { HttpException, HttpStatus } from '@nestjs/common';
import { AppErrorCode } from './app-error-codes';

export class AppException extends HttpException {
  constructor(
    code: AppErrorCode,
    message: string,
    status: HttpStatus,
    details?: Record<string, unknown>,
  ) {
    super(
      {
        statusCode: status,
        code,
        message,
        ...(details ? { details } : {}),
      },
      status,
    );
  }
}

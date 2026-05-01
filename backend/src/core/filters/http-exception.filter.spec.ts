import { HttpException, HttpStatus } from '@nestjs/common';
import type { ArgumentsHost } from '@nestjs/common';
import { HttpExceptionFilter } from './http-exception.filter';
import { AppErrorCode } from '../../common/errors/app-error-codes';

describe('HttpExceptionFilter', () => {
  function buildHost(response: any, request: any): ArgumentsHost {
    return {
      switchToHttp: () => ({
        getResponse: () => response,
        getRequest: () => request,
      }),
    } as unknown as ArgumentsHost;
  }

  it('does NOT plate RESERVATION_NOT_FOUND on a generic 404', () => {
    const filter = new HttpExceptionFilter();
    const response = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
      getHeader: jest.fn().mockReturnValue(undefined),
    };
    const request = { url: '/api/v1/users/abc', requestId: 'req-x' };

    filter.catch(
      new HttpException('Not found', HttpStatus.NOT_FOUND),
      buildHost(response, request),
    );

    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: HttpStatus.NOT_FOUND,
        code: AppErrorCode.INTERNAL_ERROR,
      }),
    );
  });

  it('does NOT plate RESERVATION_NOT_PAYABLE on a generic 409', () => {
    const filter = new HttpExceptionFilter();
    const response = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
      getHeader: jest.fn().mockReturnValue(undefined),
    };
    const request = { url: '/api/v1/users/abc', requestId: 'req-y' };

    filter.catch(
      new HttpException('Conflict', HttpStatus.CONFLICT),
      buildHost(response, request),
    );

    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: HttpStatus.CONFLICT,
        code: AppErrorCode.INTERNAL_ERROR,
      }),
    );
  });

  it('returns RATE_LIMITED payload with retryAfterSeconds on 429', () => {
    const filter = new HttpExceptionFilter();
    const response = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
      getHeader: jest.fn().mockReturnValue('9'),
    };
    const request = {
      url: '/api/v1/reservations/trips/trip-1/me',
      requestId: 'req-1',
    };

    const host = {
      switchToHttp: () => ({
        getResponse: () => response,
        getRequest: () => request,
      }),
    } as unknown as ArgumentsHost;

    filter.catch(
      new HttpException('Trop de requetes. Reessayez dans 9s.', HttpStatus.TOO_MANY_REQUESTS),
      host,
    );

    expect(response.status).toHaveBeenCalledWith(HttpStatus.TOO_MANY_REQUESTS);
    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        code: AppErrorCode.RATE_LIMITED,
        message: 'Trop de requetes. Reessayez dans 9s.',
        retryAfterSeconds: 9,
        path: '/api/v1/reservations/trips/trip-1/me',
      }),
    );
  });

  it('reads Retry-After-auth when default Retry-After is absent', () => {
    const filter = new HttpExceptionFilter();
    const response = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
      getHeader: jest
        .fn()
        .mockImplementation((name: string) =>
          name === 'Retry-After-auth' ? '15' : undefined,
        ),
    };
    const request = {
      url: '/api/v1/auth/login',
      requestId: 'req-auth-1',
    };

    filter.catch(
      new HttpException('Too many requests', HttpStatus.TOO_MANY_REQUESTS),
      buildHost(response, request),
    );

    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        retryAfterSeconds: 15,
      }),
    );
  });
});

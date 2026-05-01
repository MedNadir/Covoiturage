import { ExecutionContext } from '@nestjs/common';
import { of, throwError } from 'rxjs';
import { LoggingInterceptor } from './logging.interceptor';

describe('LoggingInterceptor', () => {
  const createExecutionContext = (body: Record<string, unknown>) => {
    const request = {
      method: 'POST',
      originalUrl: '/api/v1/payments/intents/pi_test/confirm',
      url: '/api/v1/payments/intents/pi_test/confirm',
      headers: {
        origin: 'http://localhost:5173',
        referer: 'http://localhost:5173/checkout',
        'user-agent': 'jest',
      },
      body,
    };

    const response = {
      statusCode: 200,
      setHeader: jest.fn(),
    };

    const context = {
      switchToHttp: () => ({
        getRequest: () => request,
        getResponse: () => response,
      }),
    } as unknown as ExecutionContext;

    return { context, request, response };
  };

  it('redacte les champs sensibles dans request_received', (done) => {
    const logger = {
      logHttp: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    };
    const metrics = { observeHttpRequest: jest.fn() };
    const requestContext = { getRequestId: jest.fn().mockReturnValue(undefined) };

    const interceptor = new LoggingInterceptor(
      logger as any,
      metrics as any,
      requestContext as any,
    );

    const { context } = createExecutionContext({
      paymentMethodId: 'pm_123_sensitive',
      clientSecret: 'cs_test_sensitive',
      token: 'tok_sensitive',
      nested: {
        authorization: 'Bearer very-secret-token',
        cookie: 'access_token=abc; refresh_token=def',
      },
    });

    interceptor
      .intercept(context, { handle: () => of({ ok: true }) } as any)
      .subscribe({
        complete: () => {
          const firstCall = logger.logHttp.mock.calls[0][0] as {
            event: string;
            body: Record<string, unknown>;
          };

          expect(firstCall.event).toBe('request_received');
          expect(firstCall.body.paymentMethodId).toBe('[REDACTED]');
          expect(firstCall.body.clientSecret).toBe('[REDACTED]');
          expect(firstCall.body.token).toBe('[REDACTED]');
          expect((firstCall.body.nested as Record<string, string>).authorization).toBe(
            '[REDACTED]',
          );
          expect((firstCall.body.nested as Record<string, string>).cookie).toBe(
            '[REDACTED]',
          );
          done();
        },
      });
  });

  it('redacte les tokens dans request_failed', (done) => {
    const logger = {
      logHttp: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    };
    const metrics = { observeHttpRequest: jest.fn() };
    const requestContext = { getRequestId: jest.fn().mockReturnValue(undefined) };

    const interceptor = new LoggingInterceptor(
      logger as any,
      metrics as any,
      requestContext as any,
    );

    const { context, response } = createExecutionContext({
      any: 'value',
    });
    response.statusCode = 500;

    const error = new Error('access_token=abc leaked?');

    interceptor
      .intercept(
        context,
        { handle: () => throwError(() => error) } as any,
      )
      .subscribe({
        error: () => {
          const failedCall = logger.logHttp.mock.calls.find(
            (call) => call[0]?.event === 'request_failed',
          )?.[0] as { error: string };

          expect(failedCall.error).toBe('[REDACTED]');
          done();
        },
      });
  });
});


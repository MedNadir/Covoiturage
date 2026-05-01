import type { NextFunction, Request, Response } from 'express';
import { RequestContextMiddleware } from './request-context.middleware';
import { RequestContextService } from './request-context.service';

describe('RequestContextMiddleware', () => {
  it('reuses incoming X-Request-ID and exposes it in context + response header', () => {
    const context = new RequestContextService();
    const middleware = new RequestContextMiddleware(context);

    const req = {
      headers: {
        'x-request-id': 'external-id-123',
      },
    } as unknown as Request & { requestId?: string };

    const setHeader = jest.fn();
    const res = { setHeader } as unknown as Response;

    const next: NextFunction = jest.fn(() => {
      expect(context.getRequestId()).toBe('external-id-123');
    });

    middleware.use(req, res, next);

    expect(req.requestId).toBe('external-id-123');
    expect(setHeader).toHaveBeenCalledWith('X-Request-ID', 'external-id-123');
    expect(next).toHaveBeenCalled();
  });

  it('generates a UUID when header is missing', () => {
    const context = new RequestContextService();
    const middleware = new RequestContextMiddleware(context);

    const req = {
      headers: {},
    } as unknown as Request & { requestId?: string };

    const setHeader = jest.fn();
    const res = { setHeader } as unknown as Response;

    const next: NextFunction = jest.fn(() => {
      expect(context.getRequestId()).toBe(req.requestId);
    });

    middleware.use(req, res, next);

    expect(req.requestId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(setHeader).toHaveBeenCalledWith('X-Request-ID', req.requestId);
  });
});

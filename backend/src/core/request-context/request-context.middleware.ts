import { Injectable, NestMiddleware } from '@nestjs/common';
import { randomUUID } from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { RequestContextService } from './request-context.service';

const REQUEST_ID_HEADER = 'x-request-id';
const RESPONSE_REQUEST_ID_HEADER = 'X-Request-ID';

type RequestWithRequestId = Request & {
  requestId?: string;
};

function resolveRequestId(req: Request): string {
  const rawHeader = req.headers[REQUEST_ID_HEADER];
  const headerValue = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
  const trimmedHeaderValue =
    typeof headerValue === 'string' ? headerValue.trim() : '';

  return trimmedHeaderValue || randomUUID();
}

@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  constructor(private readonly requestContext: RequestContextService) {}

  use(req: RequestWithRequestId, res: Response, next: NextFunction): void {
    const requestId = resolveRequestId(req);

    req.requestId = requestId;
    req.headers[REQUEST_ID_HEADER] = requestId;
    res.setHeader(RESPONSE_REQUEST_ID_HEADER, requestId);

    this.requestContext.run(requestId, next);
  }
}

import { ApiError, type RequestOptions } from './api-core-types';

function parseRetryAfterMs(response: Response): number | null {
  const retryAfter = response.headers.get('retry-after');
  if (!retryAfter) {
    return null;
  }

  const deltaSeconds = Number.parseInt(retryAfter, 10);
  if (Number.isFinite(deltaSeconds) && deltaSeconds >= 0) {
    return deltaSeconds * 1_000;
  }

  const retryAt = Date.parse(retryAfter);
  if (Number.isNaN(retryAt)) {
    return null;
  }

  return Math.max(0, retryAt - Date.now());
}

function buildRequestHeaders(options: RequestOptions, method: string): Headers {
  const headers = new Headers(options.headers || {});
  const csrfToken = readCookie('csrf_token');

  if (csrfToken && method !== 'GET') {
    headers.set('X-CSRF-Token', csrfToken);
  }

  if (options.idempotencyKey) {
    headers.set('Idempotency-Key', options.idempotencyKey);
  }

  return headers;
}

function buildRequestBody(
  headers: Headers,
  bodyInput?: Record<string, any> | FormData,
): BodyInit | undefined {
  if (!bodyInput) {
    return undefined;
  }

  if (bodyInput instanceof FormData) {
    return bodyInput;
  }

  headers.set('Content-Type', 'application/json');
  return JSON.stringify(bodyInput);
}

async function parseResponseBody(response: Response): Promise<any> {
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return response.json();
  }

  return response.text();
}

function toApiError(
  method: string,
  path: string,
  response: Response,
  status: number,
  payload: any,
  dev: boolean,
): ApiError {
  const message = payload?.message || payload?.error || `HTTP ${status}`;
  const code =
    typeof payload?.code === 'string' && payload.code.trim()
      ? payload.code
      : undefined;

  if (dev) {
    console.error(`[API Error] ${method} ${path}:`, {
      status,
      code,
      message,
      details: payload,
    });
  }

  const retryAfterMs = parseRetryAfterMs(response);
  const retryAfterSeconds =
    retryAfterMs !== null ? Math.max(1, Math.ceil(retryAfterMs / 1_000)) : undefined;
  const details =
    typeof payload === 'object' && payload !== null
      ? {
          ...payload,
          ...(retryAfterSeconds ? { retryAfterSeconds } : {}),
        }
      : retryAfterSeconds
        ? { payload, retryAfterSeconds }
        : payload;

  return new ApiError(status, message, code, details);
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;

  const cookies = document.cookie ? document.cookie.split(';') : [];
  for (const cookie of cookies) {
    const idx = cookie.indexOf('=');
    if (idx < 0) continue;
    const key = cookie.slice(0, idx).trim();
    if (key !== name) continue;
    return decodeURIComponent(cookie.slice(idx + 1).trim());
  }

  return null;
}

export async function performRequest<T>(
  baseUrl: string,
  path: string,
  options: RequestOptions,
  dev: boolean,
): Promise<T> {
  const url = `${baseUrl}${path}`;
  const method = options.method || 'GET';
  const headers = buildRequestHeaders(options, method);
  const body = buildRequestBody(headers, options.body);
  const response = await fetch(url, {
    method,
    headers,
    body: body as BodyInit | undefined,
    credentials: 'include',
  });
  const data = await parseResponseBody(response);
  if (!response.ok) {
    throw toApiError(method, path, response, response.status, data, dev);
  }

  return data as T;
}

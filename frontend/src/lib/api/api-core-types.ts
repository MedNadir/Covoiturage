export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE' | 'PUT';
  body?: Record<string, any> | FormData;
  headers?: Record<string, string>;
  useIdempotencyKey?: boolean;
  idempotencyKey?: string;
  bypassCache?: boolean;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public message: string,
    public code?: string,
    public details?: any,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

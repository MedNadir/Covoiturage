export function stripQueryString(path: string): string {
  const queryIndex = path.indexOf('?');
  if (queryIndex < 0) {
    return path;
  }
  return path.slice(0, queryIndex);
}

const UUID_SEGMENT_PATTERN =
  /\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}(?=\/|$)/gi;
const NUMERIC_SEGMENT_PATTERN = /\/\d+(?=\/|$)/g;

function normalizePathSegment(path: string): string {
  return path
    .replace(UUID_SEGMENT_PATTERN, '/:id')
    .replace(NUMERIC_SEGMENT_PATTERN, '/:id');
}

function stableSerialize(value: unknown): string {
  if (value === null || value === undefined) {
    return 'null';
  }

  if (Array.isArray(value)) {
    return `[${value.map((item) => stableSerialize(item)).join(',')}]`;
  }

  const valueType = typeof value;
  if (valueType === 'string') {
    return JSON.stringify(value);
  }
  if (valueType === 'number' || valueType === 'boolean') {
    return String(value);
  }

  if (value instanceof Date) {
    return JSON.stringify(value.toISOString());
  }

  if (valueType === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(
      ([left], [right]) => left.localeCompare(right),
    );
    return `{${entries
      .map(([key, entryValue]) => `${JSON.stringify(key)}:${stableSerialize(entryValue)}`)
      .join(',')}}`;
  }

  return JSON.stringify(String(value));
}

function serializeFormData(body: FormData): string {
  const serializedEntries: Array<[string, string]> = [];
  for (const [key, value] of body.entries()) {
    if (typeof value === 'string') {
      serializedEntries.push([key, value]);
      continue;
    }

    const blobValue = value as Blob & { name?: string };
    serializedEntries.push([
      key,
      `blob:${blobValue.type || 'application/octet-stream'}:${blobValue.size}:${blobValue.name ?? ''}`,
    ]);
  }

  return stableSerialize(serializedEntries);
}

export function buildApiRequestKey(
  method: string,
  path: string,
  body?: Record<string, unknown> | FormData,
): string {
  const methodLabel = method.toUpperCase();
  const baseKey = `${methodLabel} ${path}`;

  if (body === undefined) {
    return baseKey;
  }

  const bodyKey = body instanceof FormData ? serializeFormData(body) : stableSerialize(body);
  return `${baseKey} ${bodyKey}`;
}

export function buildApiEndpointScopeKey(method: string, path: string): string {
  const methodLabel = method.toUpperCase();
  const normalizedPath = normalizePathSegment(stripQueryString(path));
  return `${methodLabel} ${normalizedPath}`;
}

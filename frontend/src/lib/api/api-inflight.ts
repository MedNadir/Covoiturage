const inFlightRequests = new Map<string, Promise<unknown>>();

export function runWithInFlight<T>(
  endpointKey: string,
  enabled: boolean,
  execute: () => Promise<T>,
): Promise<T> {
  if (!enabled) {
    return execute();
  }

  const existingRequest = inFlightRequests.get(endpointKey);
  if (existingRequest) {
    return existingRequest as Promise<T>;
  }

  const request = execute().finally(() => {
    if (inFlightRequests.get(endpointKey) === request) {
      inFlightRequests.delete(endpointKey);
    }
  });

  inFlightRequests.set(endpointKey, request);
  return request;
}

export function resetInFlightRequestsForTests(): void {
  inFlightRequests.clear();
}

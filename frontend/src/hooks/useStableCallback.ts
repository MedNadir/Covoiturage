import { useCallback, useEffect, useRef } from 'react';

/**
 * Wrap a callback prop so that consumers always see a stable reference,
 * but the latest version is invoked. Use to prevent useEffect deps from
 * re-firing when a parent component does not memoize its callback prop.
 */
export function useStableCallback<TArgs extends unknown[], TReturn>(
  callback: ((...args: TArgs) => TReturn) | undefined,
): (...args: TArgs) => TReturn | undefined {
  const ref = useRef(callback);
  useEffect(() => {
    ref.current = callback;
  }, [callback]);
  return useCallback((...args: TArgs) => ref.current?.(...args), []);
}

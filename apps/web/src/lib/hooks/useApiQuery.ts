'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { errorMessage } from '@/lib/api/client';

export type QueryState<T> =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'success'; data: T };

/**
 * Loads data from the API when a component mounts (and when `deps` change),
 * exposing loading / error / success states and a `reload` function.
 * Pair it with <AsyncContent> to render the three states consistently.
 *
 *   const { state, reload } = useApiQuery((signal) => customersApi.list(signal));
 *
 * With `enabled: false` nothing is requested and the state stays "loading", e.g. for a
 * section the user's role cannot see.
 *
 * With `keepData: true` a reload keeps showing the loaded data until the new data arrives,
 * instead of going back to "loading" (for pages that refresh after an edit).
 */
export function useApiQuery<T>(
  fetcher: (signal: AbortSignal) => Promise<T>,
  deps: readonly unknown[] = [],
  options: { enabled?: boolean; keepData?: boolean } = {},
): { state: QueryState<T>; reload: () => void } {
  const enabled = options.enabled ?? true;
  const keepData = options.keepData ?? false;
  const [state, setState] = useState<QueryState<T>>({ status: 'loading' });
  const [tick, setTick] = useState(0);
  const fetcherRef = useRef(fetcher);

  // Always call the latest fetcher without making it a dependency.
  useEffect(() => {
    fetcherRef.current = fetcher;
  });

  const reload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    setState((previous) => (previous.status === 'loading' || (keepData && previous.status === 'success') ? previous : { status: 'loading' }));
    fetcherRef
      .current(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setState({ status: 'success', data });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setState({ status: 'error', message: errorMessage(error) });
      });
    return () => controller.abort();
    // Re-runs when reload() is called or a caller-supplied dependency changes.
  }, [enabled, tick, ...deps]);

  return { state, reload };
}

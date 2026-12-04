import { useCallback, useEffect, useState } from "react";
import { errorMessage } from "../lib/errors";

export interface Load<T> {
  /** Last successful result. Kept while a reload is running; cleared on error. */
  data: T | undefined;
  error: string | null;
  loading: boolean;
  reload: () => void;
}

interface LoadState<T> {
  data: T | undefined;
  error: string | null;
  loading: boolean;
}

/**
 * Runs `loader` on mount and whenever one of `deps` changes. Pass `null` to skip the call
 * (for example while the id it needs is not known yet). Stale responses are ignored.
 * `deps` must list everything the loader reads.
 */
export function useLoad<T>(loader: (() => Promise<T>) | null, deps: readonly unknown[]): Load<T> {
  const [state, setState] = useState<LoadState<T>>({ data: undefined, error: null, loading: loader !== null });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!loader) {
      setState({ data: undefined, error: null, loading: false });
      return;
    }
    let active = true;
    setState((prev) => ({ data: prev.data, error: null, loading: true }));
    loader().then(
      (data) => {
        if (active) setState({ data, error: null, loading: false });
      },
      (err: unknown) => {
        if (active) setState({ data: undefined, error: errorMessage(err), loading: false });
      },
    );
    return () => {
      active = false;
    };
    // The caller lists every value the loader reads in `deps` (the loader itself is not a dependency).
  }, [tick, ...deps]);

  const reload = useCallback(() => setTick((t) => t + 1), []);

  return { data: state.data, error: state.error, loading: state.loading, reload };
}

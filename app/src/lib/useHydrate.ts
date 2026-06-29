import { useEffect, useRef } from "react";

/**
 * Run `apply` exactly once, the first time `source` becomes truthy — the common
 * "seed local form state from server data once it arrives" pattern. Uses a ref
 * rather than a `hydrated` state flag so it doesn't trigger an extra render.
 */
export function useHydrate<T>(source: T | null | undefined, apply: (value: T) => void): void {
  const done = useRef(false);
  useEffect(() => {
    if (source && !done.current) {
      done.current = true;
      apply(source);
    }
    // apply is a fresh closure each render; we intentionally key only on source.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source]);
}

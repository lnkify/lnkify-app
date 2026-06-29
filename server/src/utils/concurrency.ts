/**
 * Map over items running at most `limit` callbacks concurrently, preserving
 * input order in the results. Used to bound DB fan-out in bulk operations so a
 * 100-item batch doesn't open 100 simultaneous connections.
 */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R> | R,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    for (;;) {
      const i = next++;
      if (i >= items.length) return;
      results[i] = await fn(items[i]!, i);
    }
  };
  const size = Math.max(1, Math.min(limit, items.length));
  await Promise.all(Array.from({ length: size }, worker));
  return results;
}

// Max simultaneous DB operations within a single bulk request.
export const BULK_CONCURRENCY = 10;

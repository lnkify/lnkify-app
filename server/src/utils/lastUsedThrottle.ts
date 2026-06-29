const lastUpdateMap = new Map<string, number>();
const THROTTLE_MS = 60000; // 1 minute

export function shouldUpdateLastUsed(keyId: string): boolean {
  const last = lastUpdateMap.get(keyId);
  if (last && Date.now() - last < THROTTLE_MS) {
    return false;
  }
  lastUpdateMap.set(keyId, Date.now());
  return true;
}

// Periodic cleanup to prevent memory leak
const cleanupInterval = setInterval(() => {
  const cutoff = Date.now() - THROTTLE_MS * 2;
  for (const [key, time] of lastUpdateMap.entries()) {
    if (time < cutoff) lastUpdateMap.delete(key);
  }
}, 300000); // every 5 minutes
cleanupInterval.unref();

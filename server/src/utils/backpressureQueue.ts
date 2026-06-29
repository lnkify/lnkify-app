import { logger } from "./logger";

type Task = () => Promise<void>;

export function createBackpressureQueue(maxConcurrency: number, maxPending: number) {
  let running = 0;
  const pendingQueue: Task[] = [];

  function pump(): void {
    while (running < maxConcurrency && pendingQueue.length > 0) {
      const task = pendingQueue.shift()!;
      running++;
      void task().finally(() => {
        running--;
        pump();
      });
    }
  }

  return {
    enqueue(task: Task): boolean {
      if (pendingQueue.length >= maxPending) {
        return false;
      }
      pendingQueue.push(task);
      pump();
      return true;
    },
    get running() { return running; },
    get pending() { return pendingQueue.length; },
  };
}

const HIT_QUEUE = createBackpressureQueue(10, 500);

export function enqueueHit(fn: () => Promise<void>): void {
  const ok = HIT_QUEUE.enqueue(async () => {
    try {
      await fn();
    } catch (err) {
      logger.error({ err }, "backpressure queue task failed");
    }
  });
  if (!ok) {
    logger.warn({ running: HIT_QUEUE.running, pending: HIT_QUEUE.pending }, "backpressure queue full — dropping hit");
  }
}

import { describe, it } from "node:test";
import assert from "node:assert";
import { mapWithConcurrency } from "../concurrency";

void describe("mapWithConcurrency", () => {
  void it("preserves input order regardless of completion order", async () => {
    const input = [50, 10, 30, 5, 40];
    const out = await mapWithConcurrency(input, 2, async (ms, i) => {
      await new Promise((r) => setTimeout(r, ms));
      return { i, ms };
    });
    assert.deepEqual(out.map((o) => o.ms), input);
    assert.deepEqual(out.map((o) => o.i), [0, 1, 2, 3, 4]);
  });

  void it("never runs more than `limit` callbacks at once", async () => {
    let active = 0;
    let peak = 0;
    await mapWithConcurrency(Array.from({ length: 20 }, (_, i) => i), 3, async () => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 5));
      active--;
      return null;
    });
    assert.ok(peak <= 3, `peak concurrency ${peak} exceeded limit 3`);
  });

  void it("handles an empty input", async () => {
    const out = await mapWithConcurrency([], 5, () => 1);
    assert.deepEqual(out, []);
  });

  void it("runs all items even when limit exceeds length", async () => {
    const out = await mapWithConcurrency([1, 2, 3], 10, (n) => n * 2);
    assert.deepEqual(out, [2, 4, 6]);
  });
});

import { describe, it, before, after } from "node:test";
import assert from "node:assert";
import { MemoryStore } from "../memoryStore";

void describe("MemoryStore", () => {
  let store: MemoryStore;

  before(() => {
    store = new MemoryStore(1000000); // long sweep to avoid interference
  });

  after(() => {
    store.destroy();
  });

  void it("allows up to the limit", async () => {
    const result = await store.hit("test-key-1", 5, 60000);
    assert.ok(result.allowed);
    assert.equal(result.remaining, 4);
  });

  void it("blocks at limit+1", async () => {
    const key = "test-key-2";
    for (let i = 0; i < 5; i++) {
      await store.hit(key, 5, 60000);
    }
    const result = await store.hit(key, 5, 60000);
    assert.ok(!result.allowed);
    assert.equal(result.remaining, 0);
  });

  void it("resets after windowMs", async () => {
    const key = "test-key-3";
    // hit the limit
    for (let i = 0; i < 5; i++) {
      await store.hit(key, 5, 100);
    }
    // should be blocked
    const blocked = await store.hit(key, 5, 100);
    assert.ok(!blocked.allowed);

    // wait for window to pass
    await new Promise((resolve) => setTimeout(resolve, 150));

    // should be allowed again
    const allowed = await store.hit(key, 5, 100);
    assert.ok(allowed.allowed);
  });
});

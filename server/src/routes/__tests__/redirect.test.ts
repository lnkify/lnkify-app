import { describe, it } from "node:test";
import assert from "node:assert";
import type { PrismaClient } from "@prisma/client";

process.env.JWT_SECRET = "test-jwt-secret00000000000000000";
process.env.APIKEY_PEPPER = "test-pepper000000000000000000000";
process.env.DATABASE_URL = "postgresql://test";

import { handleAll } from "../all";
import { slugCache } from "../../utils/slugCache";

interface LinkRuleRecord {
  type: "country" | "device" | "time";
  value: string;
  target: string;
}

interface LnkifyRecord {
  id: string;
  lnkify: string;
  target: string;
  hitCount: number;
  enableTracking: boolean;
  userId?: string | null;
  rules?: LinkRuleRecord[] | null;
}

function createMockReq(overrides: Record<string, unknown> = {}) {
  const url = (overrides.url as string) ?? "/test-slug";
  return {
    url,
    path: url.split("?")[0],
    ip: "127.0.0.1",
    headers: {} as Record<string, string | undefined>,
    query: {} as Record<string, string | undefined>,
    ...overrides,
  };
}

function createMockRes() {
  const res = {
    statusCode: 200,
    redirectUrl: "",
    body: null as unknown,
    headersSent: false,
    redirect(url: string) {
      res.redirectUrl = url;
      res.statusCode = 302;
      return res;
    },
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    send(data: unknown) {
      res.body = data;
      return res;
    },
    json(data: unknown) {
      res.body = data;
      return res;
    },
  };
  return res;
}

function buildFakePrisma(lnkifies: LnkifyRecord[], webhookCount = 0) {
  const updateCalls: Array<{ where: { id: string }; data: unknown }> = [];
  const hitCreateCalls: Array<{ data: Record<string, unknown> }> = [];
  const webhookCountCalls: Array<{ where: Record<string, unknown> }> = [];
  const webhookFindManyCalls: Array<{ where: Record<string, unknown> }> = [];

  const fakePrisma = {
    lnkify: {
      findFirst: ({ where }: { where: { lnkify: string } }) => {
        const match = lnkifies.find((l) => l.lnkify === where.lnkify);
        if (!match) return Promise.resolve(null);
        return Promise.resolve({
          target: match.target,
          id: match.id,
          hitCount: match.hitCount,
          enableTracking: match.enableTracking,
          userId: match.userId ?? null,
          rules: match.rules ?? null,
        });
      },
      update: ({ where, data }: { where: { id: string }; data: unknown }) => {
        updateCalls.push({ where, data });
        return Promise.resolve({ hitCount: 1 });
      },
    },
    hits: {
      create: (args: { data: Record<string, unknown> }) => {
        hitCreateCalls.push(args);
        return Promise.resolve({ id: "hit-1" });
      },
    },
    webhook: {
      count: (args: { where: Record<string, unknown> }) => {
        webhookCountCalls.push(args);
        return Promise.resolve(webhookCount);
      },
      findMany: (args: { where: Record<string, unknown> }) => {
        webhookFindManyCalls.push(args);
        return Promise.resolve([]);
      },
    },
  } as unknown as PrismaClient;

  return {
    fakePrisma,
    getUpdateCalls: () => updateCalls,
    getHitCreateCalls: () => hitCreateCalls,
    getWebhookCountCalls: () => webhookCountCalls,
    getWebhookFindManyCalls: () => webhookFindManyCalls,
  };
}

void describe("handleAll redirect handler", () => {
  void it("returns 302 redirect to target for known slug", async () => {
    const lnkifies: LnkifyRecord[] = [
      {
        id: "l1",
        lnkify: "test-slug",
        target: "https://example.com/page",
        hitCount: 0,
        enableTracking: false,
      },
    ];
    const { fakePrisma } = buildFakePrisma(lnkifies);
    const req = createMockReq({ url: "/test-slug" });
    const res = createMockRes();

    await handleAll(req as never, res as never, fakePrisma);

    assert.equal(res.statusCode, 302);
    assert.equal(res.redirectUrl, "https://example.com/page");
  });

  void it("returns 404 for unknown slug", async () => {
    const lnkifies: LnkifyRecord[] = [];
    const { fakePrisma } = buildFakePrisma(lnkifies);
    const req = createMockReq({ url: "/unknown-slug" });
    const res = createMockRes();

    await handleAll(req as never, res as never, fakePrisma);

    assert.equal(res.statusCode, 404);
    assert.equal(res.body, "Target not found");
  });

  void it("returns 404 for empty path", async () => {
    const lnkifies: LnkifyRecord[] = [];
    const { fakePrisma } = buildFakePrisma(lnkifies);
    const req = createMockReq({ url: "/" });
    const res = createMockRes();

    await handleAll(req as never, res as never, fakePrisma);

    assert.equal(res.statusCode, 404);
    assert.equal(res.body, "Not found");
  });

  void it("does not create hit row or increment hitCount when tracking is disabled", async () => {
    slugCache.delete("test-slug-notracking");
    const lnkifies: LnkifyRecord[] = [
      {
        id: "l1",
        lnkify: "test-slug-notracking",
        target: "https://example.com",
        hitCount: 0,
        enableTracking: false,
      },
    ];
    const { fakePrisma, getHitCreateCalls, getUpdateCalls } = buildFakePrisma(lnkifies);
    const req = createMockReq({ url: "/test-slug-notracking" });
    const res = createMockRes();

    await handleAll(req as never, res as never, fakePrisma);

    assert.equal(res.statusCode, 302);
    assert.equal(getHitCreateCalls().length, 0);
    assert.equal(getUpdateCalls().length, 0);
  });

  void it("creates hit row and increments hitCount when tracking is enabled", { timeout: 10000 }, async () => {
    slugCache.delete("test-slug-tracking");
    const lnkifies: LnkifyRecord[] = [
      {
        id: "l1",
        lnkify: "test-slug-tracking",
        target: "https://example.com",
        hitCount: 0,
        enableTracking: true,
      },
    ];
    const { fakePrisma, getHitCreateCalls, getUpdateCalls } = buildFakePrisma(lnkifies);
    const req = createMockReq({ url: "/test-slug-tracking" });
    const res = createMockRes();

    const originalNodeEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = "development";

      await handleAll(req as never, res as never, fakePrisma);

      await new Promise((resolve) => setTimeout(resolve, 500));

      const hitCalls = getHitCreateCalls();
      const updateCalls = getUpdateCalls();

      assert.ok(hitCalls.length >= 1, "Expected hits.create to be called when tracking is enabled");
      assert.equal(hitCalls[0]!.data.lnkifyId, "l1");
      assert.ok(updateCalls.length >= 1, "Expected lnkify.update (hitCount increment) to be called");
      assert.deepEqual(updateCalls[0]!.data, { hitCount: { increment: 1 } });
    } finally {
      process.env.NODE_ENV = originalNodeEnv;
    }
  });

  void it("records a hit on a WARM cache hit when tracking is enabled", { timeout: 10000 }, async () => {
    slugCache.delete("test-slug-warm");
    const lnkifies: LnkifyRecord[] = [
      {
        id: "l-warm",
        lnkify: "test-slug-warm",
        target: "https://example.com/warm",
        hitCount: 0,
        enableTracking: true,
      },
    ];
    const { fakePrisma, getHitCreateCalls, getUpdateCalls } = buildFakePrisma(lnkifies);

    const originalNodeEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = "development";

      // Pre-populate the cache so the redirect is served from a warm cache.
      slugCache.set("test-slug-warm", { target: "https://example.com/warm", id: "l-warm", enableTracking: true, ownerUserId: null, hasWebhooks: false, rules: [] });

      const req = createMockReq({ url: "/test-slug-warm" });
      const res = createMockRes();

      await handleAll(req as never, res as never, fakePrisma);

      assert.equal(res.statusCode, 302);
      assert.equal(res.redirectUrl, "https://example.com/warm");

      await new Promise((resolve) => setTimeout(resolve, 500));

      const hitCalls = getHitCreateCalls();
      const updateCalls = getUpdateCalls();

      assert.ok(hitCalls.length >= 1, "Expected hits.create to be called on warm cache hit when tracking is enabled");
      assert.equal(hitCalls[0]!.data.lnkifyId, "l-warm");
      assert.ok(updateCalls.length >= 1, "Expected lnkify.update (hitCount increment) on warm cache hit");
      assert.deepEqual(updateCalls[0]!.data, { hitCount: { increment: 1 } });
    } finally {
      slugCache.delete("test-slug-warm");
      process.env.NODE_ENV = originalNodeEnv;
    }
  });

  void it("rejects non-http targets with 400", async () => {
    slugCache.delete("test-slug-nonhttp");
    const lnkifies: LnkifyRecord[] = [
      {
        id: "l1",
        lnkify: "test-slug-nonhttp",
        target: "javascript:alert(1)",
        hitCount: 0,
        enableTracking: false,
      },
    ];
    const { fakePrisma } = buildFakePrisma(lnkifies);
    const req = createMockReq({ url: "/test-slug-nonhttp" });
    const res = createMockRes();

    await handleAll(req as never, res as never, fakePrisma);

    assert.equal(res.statusCode, 400);
    assert.equal(res.body, "Invalid redirect target");
  });

  void it("does NOT query webhooks on redirect when owner has no enabled webhooks", async () => {
    slugCache.delete("test-slug-nowh");
    const lnkifies: LnkifyRecord[] = [
      { id: "l1", lnkify: "test-slug-nowh", target: "https://example.com", hitCount: 0, enableTracking: false, userId: "owner-1" },
    ];
    const { fakePrisma, getWebhookFindManyCalls } = buildFakePrisma(lnkifies, 0);
    const req = createMockReq({ url: "/test-slug-nowh" });
    const res = createMockRes();

    await handleAll(req as never, res as never, fakePrisma);
    await new Promise((r) => setTimeout(r, 50));

    assert.equal(res.statusCode, 302);
    assert.equal(getWebhookFindManyCalls().length, 0, "fireEvent must be skipped when owner has no webhooks");
  });

  void it("does NOT query webhooks for an anonymous (ownerless) link", async () => {
    slugCache.delete("test-slug-anon");
    const lnkifies: LnkifyRecord[] = [
      { id: "l1", lnkify: "test-slug-anon", target: "https://example.com", hitCount: 0, enableTracking: false, userId: null },
    ];
    const { fakePrisma, getWebhookFindManyCalls, getWebhookCountCalls } = buildFakePrisma(lnkifies, 5);
    const req = createMockReq({ url: "/test-slug-anon" });
    const res = createMockRes();

    await handleAll(req as never, res as never, fakePrisma);
    await new Promise((r) => setTimeout(r, 50));

    assert.equal(res.statusCode, 302);
    assert.equal(getWebhookCountCalls().length, 0, "no webhook.count for anonymous link");
    assert.equal(getWebhookFindManyCalls().length, 0, "no fireEvent for anonymous link");
  });

  void it("fires webhook (scoped to owner) when owner has enabled webhooks", async () => {
    slugCache.delete("test-slug-wh");
    const lnkifies: LnkifyRecord[] = [
      { id: "l1", lnkify: "test-slug-wh", target: "https://example.com", hitCount: 0, enableTracking: false, userId: "owner-7" },
    ];
    const { fakePrisma, getWebhookFindManyCalls } = buildFakePrisma(lnkifies, 1);
    const req = createMockReq({ url: "/test-slug-wh" });
    const res = createMockRes();

    await handleAll(req as never, res as never, fakePrisma);
    await new Promise((r) => setTimeout(r, 50));

    assert.equal(res.statusCode, 302);
    const calls = getWebhookFindManyCalls();
    assert.equal(calls.length, 1, "fireEvent should query webhooks once");
    assert.equal(calls[0]!.where.userId, "owner-7", "webhook query must be scoped to the link owner");
  });

  void it("evaluates a device rule and redirects to the matched target with matchedRuleId", { timeout: 10000 }, async () => {
    slugCache.delete("test-slug-rule-device");
    const lnkifies: LnkifyRecord[] = [
      {
        id: "l1",
        lnkify: "test-slug-rule-device",
        target: "https://default.example.com",
        hitCount: 0,
        enableTracking: true,
        userId: "owner-9",
        rules: [{ type: "device", value: "mobile", target: "https://mobile.example.com" }],
      },
    ];
    const { fakePrisma, getHitCreateCalls } = buildFakePrisma(lnkifies, 0);

    const originalNodeEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = "development";
      const req = createMockReq({
        url: "/test-slug-rule-device",
        headers: { "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148" },
      });
      const res = createMockRes();

      await handleAll(req as never, res as never, fakePrisma);
      await new Promise((r) => setTimeout(r, 300));

      assert.equal(res.statusCode, 302);
      assert.equal(res.redirectUrl, "https://mobile.example.com");
      const hits = getHitCreateCalls();
      assert.ok(hits.length >= 1);
      assert.equal(hits[0]!.data.matchedRuleId, "0", "matchedRuleId should be the rule index");
    } finally {
      process.env.NODE_ENV = originalNodeEnv;
    }
  });

  void it("falls back to default target when no rule matches", async () => {
    slugCache.delete("test-slug-rule-nomatch");
    const lnkifies: LnkifyRecord[] = [
      {
        id: "l1",
        lnkify: "test-slug-rule-nomatch",
        target: "https://default.example.com",
        hitCount: 0,
        enableTracking: false,
        userId: "owner-9",
        rules: [{ type: "device", value: "mobile", target: "https://mobile.example.com" }],
      },
    ];
    const { fakePrisma } = buildFakePrisma(lnkifies, 0);
    const req = createMockReq({
      url: "/test-slug-rule-nomatch",
      headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36" },
    });
    const res = createMockRes();

    await handleAll(req as never, res as never, fakePrisma);

    assert.equal(res.statusCode, 302);
    assert.equal(res.redirectUrl, "https://default.example.com");
  });

  void it("evaluates a time rule covering the current hour", async () => {
    slugCache.delete("test-slug-rule-time");
    const hour = new Date().getHours();
    const start = String(hour).padStart(2, "0");
    const end = String((hour + 1) % 24).padStart(2, "0");
    const lnkifies: LnkifyRecord[] = [
      {
        id: "l1",
        lnkify: "test-slug-rule-time",
        target: "https://default.example.com",
        hitCount: 0,
        enableTracking: false,
        userId: "owner-9",
        rules: [{ type: "time", value: `${start}-${end}`, target: "https://time.example.com" }],
      },
    ];
    const { fakePrisma } = buildFakePrisma(lnkifies, 0);
    const req = createMockReq({ url: "/test-slug-rule-time" });
    const res = createMockRes();

    await handleAll(req as never, res as never, fakePrisma);

    assert.equal(res.statusCode, 302);
    assert.equal(res.redirectUrl, "https://time.example.com");
  });
});

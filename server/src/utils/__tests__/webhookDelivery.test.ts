import { describe, it, before, after } from "node:test";
import assert from "node:assert";
import crypto from "crypto";
import { validateWebhookUrl, deliverWebhook, fireEvent, __setWebhookHostResolver } from "../webhookDelivery";

// Delivery tests mock fetch, not the network. Stub the SSRF host resolver so
// public-looking test hostnames resolve to a public IP instead of hitting real
// DNS (which would NXDOMAIN on hosts like a.example.com). Individual tests can
// still override this to simulate a private/rebound address.
before(() => __setWebhookHostResolver(() => Promise.resolve(["93.184.216.34"])));
after(() => __setWebhookHostResolver(null));

void describe("validateWebhookUrl", () => {
  void it("accepts valid https URL", () => {
    assert.doesNotThrow(() => validateWebhookUrl("https://example.com/webhook"));
  });

  void it("rejects localhost URL", () => {
    assert.throws(() => validateWebhookUrl("https://localhost/webhook"), /private|loopback/);
  });

  void it("rejects private IP URL", () => {
    assert.throws(() => validateWebhookUrl("https://127.0.0.1/webhook"), /private|loopback/);
    assert.throws(() => validateWebhookUrl("https://192.168.1.1/webhook"), /private|loopback/);
    assert.throws(() => validateWebhookUrl("https://10.0.0.1/webhook"), /private|loopback/);
  });

  void it("rejects non-HTTP protocol", () => {
    assert.throws(() => validateWebhookUrl("ftp://example.com"), /HTTP or HTTPS/);
  });

  void it("rejects invalid URL", () => {
    assert.throws(() => validateWebhookUrl("not-a-url"), /Invalid|URL/);
  });

  void it("rejects 172.16.0.1 (private range)", () => {
    assert.throws(() => validateWebhookUrl("https://172.16.0.1/webhook"), /private|loopback/);
  });

  void it("rejects 0.0.0.0", () => {
    assert.throws(() => validateWebhookUrl("https://0.0.0.0/webhook"), /private|loopback/);
  });

  void it("rejects 169.254.1.1 (link-local)", () => {
    assert.throws(() => validateWebhookUrl("https://169.254.1.1/webhook"), /private|loopback/);
  });

  void it("rejects fc00::1 (unique local IPv6)", () => {
    assert.throws(() => validateWebhookUrl("https://[fc00::1]/webhook"), /private|loopback/);
  });

  void it("rejects fd00::1 (unique local IPv6)", () => {
    assert.throws(() => validateWebhookUrl("https://[fd00::1]/webhook"), /private|loopback/);
  });

  void it("rejects fe80::1 (link-local IPv6)", () => {
    assert.throws(() => validateWebhookUrl("https://[fe80::1]/webhook"), /private|loopback/);
  });

  void it("rejects ::1 (IPv6 loopback)", () => {
    assert.throws(() => validateWebhookUrl("https://[::1]/webhook"), /private|loopback/);
  });
});

void describe("deliverWebhook", () => {
  void it("sends payload with correct HMAC-SHA256 signature header", async () => {
    const secret = "whsec_test_secret";
    const webhookUrl = "https://example.com/hooks";
    const webhookId = "wh_123";
    const event = "link.created";
    const data = { slug: "test" };

    const deliveries: Array<{
      webhookId: string;
      event: string;
      status: number;
      response: string | null;
    }> = [];

    const fakePrisma = {
      webhook: {
        findUnique: ({ where }: { where: { id: string } }) => {
          if (where.id === webhookId) {
            return Promise.resolve({
              id: webhookId,
              url: webhookUrl,
              secret,
              enabled: true,
            });
          }
          return Promise.resolve(null);
        },
      },
      webhookDelivery: {
        create: (args: { data: { webhookId: string; event: string; status: number; response: string | null } }) => {
          deliveries.push(args.data);
          return Promise.resolve({ id: "d_1" });
        },
      },
    };

    let capturedHeaders: Record<string, string> = {};
    let capturedBody = "";

    const originalFetch = global.fetch;
    global.fetch = ((url: string, init: RequestInit) => {
      capturedHeaders = (init.headers as Record<string, string>) || {};
      capturedBody = init.body as string;
      return Promise.resolve(new Response("OK", { status: 200 }));
    }) as typeof global.fetch;

    try {
      await deliverWebhook(fakePrisma as never, webhookId, event, data);

      const payload = JSON.parse(capturedBody) as Record<string, unknown>;
      assert.equal(payload.event, event);
      assert.ok(payload.timestamp);
      assert.deepEqual(payload.data, data);

      const expectedSig = crypto.createHmac("sha256", secret).update(capturedBody).digest("hex");
      assert.equal(capturedHeaders["X-Lnkify-Signature"], expectedSig);
      assert.equal(capturedHeaders["X-Lnkify-Event"], event);
      assert.equal(capturedHeaders["Content-Type"], "application/json");

      assert.equal(deliveries.length, 1);
      assert.ok(deliveries[0]);
      assert.equal(deliveries[0].status, 200);
    } finally {
      global.fetch = originalFetch;
    }
  });

  void it("does not deliver when webhook is disabled", async () => {
    const fakePrisma = {
      webhook: {
        findUnique: () => Promise.resolve({ id: "wh_1", url: "https://example.com", secret: "s", enabled: false }),
      },
      webhookDelivery: {
        create: () => Promise.resolve({}),
      },
    };

    let fetchCalled = false;
    const originalFetch = global.fetch;
    global.fetch = (() => {
      fetchCalled = true;
      return Promise.resolve(new Response("OK"));
    });

    try {
      await deliverWebhook(fakePrisma as never, "wh_1", "test", {});
      assert.equal(fetchCalled, false);
    } finally {
      global.fetch = originalFetch;
    }
  });

  void it("does not deliver when webhook not found", async () => {
    const fakePrisma = {
      webhook: {
        findUnique: () => Promise.resolve(null),
      },
      webhookDelivery: {
        create: () => Promise.resolve({}),
      },
    };

    let fetchCalled = false;
    const originalFetch = global.fetch;
    global.fetch = (() => {
      fetchCalled = true;
      return Promise.resolve(new Response("OK"));
    });

    try {
      await deliverWebhook(fakePrisma as never, "wh_missing", "test", {});
      assert.equal(fetchCalled, false);
    } finally {
      global.fetch = originalFetch;
    }
  });

  void it("blocks delivery when the host rebinds to a private IP (no SSRF)", async () => {
    const deliveries: Array<{ status: number; response: string | null }> = [];
    const fakePrisma = {
      webhook: {
        findUnique: () =>
          Promise.resolve({ id: "wh_1", url: "https://rebind.example.com/hook", secret: "s", enabled: true }),
      },
      webhookDelivery: {
        create: (args: { data: { status: number; response: string | null } }) => {
          deliveries.push(args.data);
          return Promise.resolve({});
        },
      },
    };

    let fetchCalled = false;
    const originalFetch = global.fetch;
    global.fetch = (() => {
      fetchCalled = true;
      return Promise.resolve(new Response("OK"));
    });
    // Simulate DNS rebinding: the public-looking host resolves to a private IP.
    __setWebhookHostResolver(() => Promise.resolve(["169.254.169.254"]));

    try {
      await deliverWebhook(fakePrisma as never, "wh_1", "test", {});
      assert.equal(fetchCalled, false, "fetch must never run for a host that resolves private");
      assert.ok(deliveries.length > 0, "a failed delivery should be recorded");
    } finally {
      global.fetch = originalFetch;
      __setWebhookHostResolver(() => Promise.resolve(["93.184.216.34"]));
    }
  });

  void it("records failed delivery when all retries exhausted", async () => {
    const deliveries: Array<{ status: number; response: string | null }> = [];
    const fakePrisma = {
      webhook: {
        findUnique: () =>
          Promise.resolve({
            id: "wh_1",
            url: "https://example.com/fail",
            secret: "s",
            enabled: true,
          }),
      },
      webhookDelivery: {
        create: (args: { data: { webhookId: string; event: string; status: number; response: string | null } }) => {
          deliveries.push(args.data);
          return Promise.resolve({});
        },
      },
    };

    const originalFetch = global.fetch;
    global.fetch = (() => {
      return Promise.resolve(new Response("Server Error", { status: 500 }));
    });

    try {
      await deliverWebhook(fakePrisma as never, "wh_1", "test", {});
      assert.ok(deliveries.length > 0);
      const lastDelivery = deliveries[deliveries.length - 1]!;
      assert.ok(lastDelivery.status === 500 || lastDelivery.response !== null);
    } finally {
      global.fetch = originalFetch;
    }
  });
});

void describe("fireEvent tenant scoping", () => {
  void it("only queries webhooks for the owning user (no cross-tenant leak)", async () => {
    const findManyCalls: Array<{ where: Record<string, unknown> }> = [];
    const fakePrisma = {
      webhook: {
        // Owner A has a webhook; owner B also has one. We must only ever match A.
        findMany: (args: { where: { userId: string } }) => {
          findManyCalls.push(args);
          if (args.where.userId === "owner-A") {
            return Promise.resolve([{ id: "wh-A", url: "https://a.example.com", secret: "s", enabled: true }]);
          }
          return Promise.resolve([]);
        },
        findUnique: ({ where }: { where: { id: string } }) => {
          if (where.id === "wh-A") {
            return Promise.resolve({ id: "wh-A", url: "https://a.example.com", secret: "s", enabled: true });
          }
          return Promise.resolve(null);
        },
      },
      webhookDelivery: { create: () => Promise.resolve({}) },
    };

    const fetchedUrls: string[] = [];
    const originalFetch = global.fetch;
    global.fetch = ((url: string) => {
      fetchedUrls.push(url);
      return Promise.resolve(new Response("OK", { status: 200 }));
    }) as typeof global.fetch;

    try {
      await fireEvent(fakePrisma as never, "owner-A", "link.clicked", { id: "l1" });

      assert.equal(findManyCalls.length, 1);
      assert.equal(findManyCalls[0]!.where.userId, "owner-A", "query must be scoped to owner-A");
      assert.equal(findManyCalls[0]!.where.enabled, true);
      // Only owner A's endpoint should be hit — never owner B's.
      assert.deepEqual(fetchedUrls, ["https://a.example.com"]);
    } finally {
      global.fetch = originalFetch;
    }
  });

  void it("owner B's event does not reach owner A's webhook", async () => {
    const fakePrisma = {
      webhook: {
        findMany: (args: { where: { userId: string } }) => {
          // Only owner A has a webhook configured.
          if (args.where.userId === "owner-A") {
            return Promise.resolve([{ id: "wh-A", url: "https://a.example.com", secret: "s", enabled: true }]);
          }
          return Promise.resolve([]);
        },
        findUnique: () => Promise.resolve(null),
      },
      webhookDelivery: { create: () => Promise.resolve({}) },
    };

    let fetchCalled = false;
    const originalFetch = global.fetch;
    global.fetch = (() => {
      fetchCalled = true;
      return Promise.resolve(new Response("OK"));
    });

    try {
      // Owner B fires an event; owner A's webhook must NOT fire.
      await fireEvent(fakePrisma as never, "owner-B", "link.clicked", { id: "l2" });
      assert.equal(fetchCalled, false, "no webhook should fire for owner-B");
    } finally {
      global.fetch = originalFetch;
    }
  });
});

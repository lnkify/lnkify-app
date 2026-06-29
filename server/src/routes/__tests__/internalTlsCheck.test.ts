import { describe, it } from "node:test";
import assert from "node:assert";
import type { PrismaClient } from "@prisma/client";

process.env.JWT_SECRET = "test-jwt-secret00000000000000000";
process.env.DATABASE_URL = "postgresql://test";
process.env.CADDY_TLS_CHECK_SECRET = "test-shared-secret";

import { handleTlsCheck } from "../internalTlsCheck";

interface DomainRecord {
  id: string;
  hostname: string;
  verified: boolean;
}

function createMockReq(overrides: Record<string, unknown> = {}) {
  return {
    query: { domain: "example.com" },
    headers: {
      "x-tls-check-secret": "test-shared-secret",
    },
    ...overrides,
  };
}

function createMockRes() {
  const res = {
    statusCode: 200,
    body: null as unknown,
    headers: {} as Record<string, string>,
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    json(data: unknown) {
      res.body = data;
      return res;
    },
    setHeader(name: string, value: string) {
      res.headers[name] = value;
      return res;
    },
  };
  return res;
}

function buildFakePrisma(domains: DomainRecord[]) {
  return {
    domain: {
      findUnique: ({ where }: { where: { hostname: string; verified: boolean } }) => {
        const match = domains.find(
          d => d.hostname === where.hostname && d.verified === where.verified,
        );
        return Promise.resolve(match || null);
      },
    },
  } as unknown as PrismaClient;
}

void describe("handleTlsCheck route handler", () => {
  void it("returns 200 for verified domain", async () => {
    const domains: DomainRecord[] = [
      { id: "d1", hostname: "example.com", verified: true },
    ];
    const prisma = buildFakePrisma(domains);
    const req = createMockReq({ query: { domain: "example.com" } });
    const res = createMockRes();

    await handleTlsCheck(req as never, res as never, prisma);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { allowed: true });
  });

  void it("returns 403 for unverified domain", async () => {
    const domains: DomainRecord[] = [
      { id: "d2", hostname: "unverified.com", verified: false },
    ];
    const prisma = buildFakePrisma(domains);
    const req = createMockReq({ query: { domain: "unverified.com" } });
    const res = createMockRes();

    await handleTlsCheck(req as never, res as never, prisma);

    assert.equal(res.statusCode, 403);
    assert.deepEqual(res.body, { allowed: false, reason: "Domain not verified" });
  });

  void it("returns 403 for unknown domain", async () => {
    const domains: DomainRecord[] = [];
    const prisma = buildFakePrisma(domains);
    const req = createMockReq({ query: { domain: "unknown.com" } });
    const res = createMockRes();

    await handleTlsCheck(req as never, res as never, prisma);

    assert.equal(res.statusCode, 403);
    assert.deepEqual(res.body, { allowed: false, reason: "Domain not verified" });
  });

  void it("returns 400 for missing domain parameter", async () => {
    const domains: DomainRecord[] = [];
    const prisma = buildFakePrisma(domains);
    const req = createMockReq({ query: {} });
    const res = createMockRes();

    await handleTlsCheck(req as never, res as never, prisma);

    assert.equal(res.statusCode, 400);
    assert.deepEqual(res.body, { error: "Missing domain parameter" });
  });

  void it("lowercases and trims domain before lookup", async () => {
    const domains: DomainRecord[] = [
      { id: "d1", hostname: "example.com", verified: true },
    ];
    const prisma = buildFakePrisma(domains);
    const req = createMockReq({ query: { domain: "  Example.COM  " } });
    const res = createMockRes();

    await handleTlsCheck(req as never, res as never, prisma);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { allowed: true });
  });

  void it("returns 401 when secret header is missing", async () => {
    const domains: DomainRecord[] = [];
    const prisma = buildFakePrisma(domains);
    const req = createMockReq({
      headers: {},
    });
    const res = createMockRes();

    await handleTlsCheck(req as never, res as never, prisma);

    assert.equal(res.statusCode, 401);
    assert.deepEqual(res.body, { error: "Unauthorized" });
  });

  void it("returns 401 when secret header is wrong", async () => {
    const domains: DomainRecord[] = [];
    const prisma = buildFakePrisma(domains);
    const req = createMockReq({
      headers: { "x-tls-check-secret": "wrong-secret" },
    });
    const res = createMockRes();

    await handleTlsCheck(req as never, res as never, prisma);

    assert.equal(res.statusCode, 401);
    assert.deepEqual(res.body, { error: "Unauthorized" });
  });
});

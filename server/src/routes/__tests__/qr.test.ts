import { describe, it } from "node:test";
import assert from "node:assert";
import type { PrismaClient } from "@prisma/client";

process.env.JWT_SECRET = "test-jwt-secret00000000000000000";
process.env.DATABASE_URL = "postgresql://test";

import { handleQR } from "../qr";

interface LnkifyRecord {
  id: string;
  lnkify: string;
  target: string;
  hitCount?: number;
  enableTracking?: boolean;
}

function createMockReq(overrides: Record<string, unknown> = {}) {
  return {
    params: { slug: "test-slug" },
    query: {},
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
    send(data: unknown) {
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

function buildFakePrisma(lnkifies: LnkifyRecord[]) {
  const find = ({ where }: { where: { lnkify: string } }) => {
    const match = lnkifies.find((l) => l.lnkify === where.lnkify);
    if (!match) return Promise.resolve(null);
    return Promise.resolve({
      target: match.target,
      id: match.id,
    });
  };
  return {
    lnkify: {
      findFirst: find,
      findUnique: find,
    },
  } as unknown as PrismaClient;
}

void describe("handleQR route handler", () => {
  void it("returns SVG for known slug", async () => {
    const lnkifies: LnkifyRecord[] = [
      { id: "l1", lnkify: "test-slug", target: "https://example.com" },
    ];
    const prisma = buildFakePrisma(lnkifies);
    const req = createMockReq();
    const res = createMockRes();

    await handleQR(req as never, res as never, prisma);

    assert.equal(res.statusCode, 200);
    assert.equal(res.headers["Content-Type"], "image/svg+xml");
    assert.ok((res.body as string).includes("<svg"));
  });

  void it("returns PNG for png format", async () => {
    const lnkifies: LnkifyRecord[] = [
      { id: "l1", lnkify: "test-slug", target: "https://example.com" },
    ];
    const prisma = buildFakePrisma(lnkifies);
    const req = createMockReq({ params: { slug: "test-slug", format: "png" } });
    const res = createMockRes();

    await handleQR(req as never, res as never, prisma);

    assert.equal(res.statusCode, 200);
    assert.equal(res.headers["Content-Type"], "image/png");
    assert.ok(Buffer.isBuffer(res.body));
  });

  void it("returns 404 for unknown slug", async () => {
    const lnkifies: LnkifyRecord[] = [];
    const prisma = buildFakePrisma(lnkifies);
    const req = createMockReq({ params: { slug: "unknown" } });
    const res = createMockRes();

    await handleQR(req as never, res as never, prisma);

    assert.equal(res.statusCode, 404);
    assert.equal(res.body, "Shortlink not found");
  });

  void it("returns 400 for missing slug", async () => {
    const lnkifies: LnkifyRecord[] = [];
    const prisma = buildFakePrisma(lnkifies);
    const req = createMockReq({ params: {} });
    const res = createMockRes();

    await handleQR(req as never, res as never, prisma);

    assert.equal(res.statusCode, 400);
    assert.equal(res.body, "Missing slug");
  });
});

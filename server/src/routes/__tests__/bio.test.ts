import { describe, it } from "node:test";
import assert from "node:assert";
import type { PrismaClient } from "@prisma/client";

process.env.JWT_SECRET = "test-jwt-secret00000000000000000";
process.env.DATABASE_URL = "postgresql://test";

import { handleBio } from "../bio";

interface BioPageRecord {
  id: string;
  slug: string;
  title: string | null;
  links: Array<{ order: number; label: string | null; url: string }>;
}

function createMockReq(overrides: Record<string, unknown> = {}) {
  return {
    params: { slug: "testbio" },
    ip: "127.0.0.1",
    headers: { "user-agent": "test-agent" },
    ...overrides,
  } as never;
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

function buildFakePrisma(pages: BioPageRecord[]) {
  return {
    bioPage: {
      findUnique: ({ where }: { where: { slug: string }; include: unknown }) => {
        const match = pages.find(p => p.slug === where.slug);
        return Promise.resolve(match || null);
      },
    },
  } as unknown as PrismaClient;
}

void describe("handleBio route handler", () => {
  void it("returns SSR HTML for known slug", async () => {
    const pages: BioPageRecord[] = [
      {
        id: "bp1",
        slug: "testbio",
        title: "My Bio",
        links: [
          { order: 0, label: "GitHub", url: "https://github.com/test" },
          { order: 1, label: "Twitter", url: "https://twitter.com/test" },
        ],
      },
    ];
    const prisma = buildFakePrisma(pages);
    const req = createMockReq();
    const res = createMockRes();

    await handleBio(req, res as never, prisma);

    assert.equal(res.statusCode, 200);
    assert.equal(res.headers["Content-Type"], "text/html; charset=utf-8");

    const html = res.body as string;
    assert.ok(html.includes("<!DOCTYPE html>"));
    assert.ok(html.includes("<title>My Bio</title>"));
    assert.ok(html.includes('href="https://github.com/test"'));
    assert.ok(html.includes("GitHub"));
    assert.ok(html.includes('href="https://twitter.com/test"'));
    assert.ok(html.includes("Twitter"));
    assert.ok(html.includes("bio-container"));
    assert.ok(html.includes("bio-link"));
  });

  void it("uses slug as title when title is null", async () => {
    const pages: BioPageRecord[] = [
      {
        id: "bp2",
        slug: "my-slug",
        title: null,
        links: [],
      },
    ];
    const prisma = buildFakePrisma(pages);
    const req = createMockReq({ params: { slug: "my-slug" } });
    const res = createMockRes();

    await handleBio(req, res as never, prisma);

    assert.equal(res.statusCode, 200);
    const html = res.body as string;
    assert.ok(html.includes("<title>my-slug</title>"));
  });

  void it("uses URL as link text when label is null", async () => {
    const pages: BioPageRecord[] = [
      {
        id: "bp3",
        slug: "nolabel",
        title: "No Label",
        links: [
          { order: 0, label: null, url: "https://example.com/page" },
        ],
      },
    ];
    const prisma = buildFakePrisma(pages);
    const req = createMockReq({ params: { slug: "nolabel" } });
    const res = createMockRes();

    await handleBio(req, res as never, prisma);

    const html = res.body as string;
    assert.ok(html.includes("https://example.com/page"));
  });

  void it("returns 404 for unknown slug", async () => {
    const pages: BioPageRecord[] = [];
    const prisma = buildFakePrisma(pages);
    const req = createMockReq({ params: { slug: "unknownbio" } });
    const res = createMockRes();

    await handleBio(req, res as never, prisma);

    assert.equal(res.statusCode, 404);
    assert.equal(res.body, "Bio page not found");
  });

  void it("returns 404 for missing slug", async () => {
    const pages: BioPageRecord[] = [];
    const prisma = buildFakePrisma(pages);
    const req = createMockReq({ params: {} });
    const res = createMockRes();

    await handleBio(req, res as never, prisma);

    assert.equal(res.statusCode, 404);
    assert.equal(res.body, "Not found");
  });
});

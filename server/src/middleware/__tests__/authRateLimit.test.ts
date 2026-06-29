import { describe, it, before, after } from "node:test";
import assert from "node:assert";
import { MemoryStore } from "../../utils/rateLimit/memoryStore";
import { authRateLimitMiddleware } from "../authRateLimit";
import type { Request, Response } from "express";

function makeReq(body: unknown, ip = "127.0.0.1"): Request {
  return { body, ip } as unknown as Request;
}

interface MockRes extends Response {
  getStatus(): number;
  getHeaders(): Record<string, string | number>;
  getBody(): unknown;
}

function makeRes(): MockRes {
  let _status = 200;
  const _headers: Record<string, string | number> = {};
  let _body: unknown = null;
  const res: Record<string, unknown> = {};
  res.setHeader = (name: string, value: string | number) => { _headers[name] = value; };
  res.status = (code: number) => {
    _status = code;
    return {
      json: (body: unknown) => { _body = body; },
    };
  };
  res.getStatus = () => _status;
  res.getHeaders = () => _headers;
  res.getBody = () => _body;
  return res as unknown as MockRes;
}

void describe("authRateLimitMiddleware", () => {
  let store: MemoryStore;

  before(() => {
    store = new MemoryStore(1000000);
  });

  after(() => {
    store.destroy();
  });

  void it("allows auth mutations up to the limit", async () => {
    const key = "test-allow-" + Date.now();
    for (let i = 0; i < 4; i++) {
      await store.hit(`auth:minute:ip:${key}`, 5, 60000);
      await store.hit(`auth:hour:ip:${key}`, 20, 3600000);
    }
    const m = await store.hit(`auth:minute:ip:${key}`, 5, 60000);
    assert.ok(m.allowed);
    assert.equal(m.remaining, 0);

    const b = await store.hit(`auth:minute:ip:${key}`, 5, 60000);
    assert.ok(!b.allowed);
  });

  void it("non-auth operations are NOT rate-limited by auth middleware", async () => {
    const middleware = authRateLimitMiddleware({
      store, windowMs: 60000, limit: 5, hourWindowMs: 3600000, hourLimit: 20,
    });
    const req = makeReq({ operationName: "GetLink" });
    const res = makeRes();
    let called = false;

    await new Promise<void>((resolve) => {
      middleware(req, res, () => { called = true; resolve(); });
    });

    assert.ok(called);
    assert.equal(res.getStatus(), 200);
  });

  void it("sets correct rate limit headers on auth operation", async () => {
    const middleware = authRateLimitMiddleware({
      store, windowMs: 60000, limit: 5, hourWindowMs: 3600000, hourLimit: 20,
    });
    const req = makeReq({ operationName: "Login" });
    const res = makeRes();
    let called = false;

    await new Promise<void>((resolve) => {
      middleware(req, res, () => { called = true; resolve(); });
    });

    assert.ok(called);
    assert.equal(res.getHeaders()["RateLimit-Limit"], 5);
    assert.ok("RateLimit-Remaining" in res.getHeaders());
    assert.ok("RateLimit-Reset" in res.getHeaders());
  });

  void it("returns 429 with Retry-After when limit exceeded", async () => {
    const key = "test-429-" + Date.now();
    for (let i = 0; i < 5; i++) {
      await store.hit(`auth:minute:ip:${key}`, 5, 60000);
      await store.hit(`auth:hour:ip:${key}`, 20, 3600000);
    }

    const middleware = authRateLimitMiddleware({
      store, windowMs: 60000, limit: 5, hourWindowMs: 3600000, hourLimit: 20,
    });
    const req = makeReq({ operationName: "Login" }, key);
    const res = makeRes();

    middleware(req, res, () => { /* next is not called when rate-limited */ });
    await new Promise((resolve) => setTimeout(resolve, 0));

    assert.equal(res.getStatus(), 429);
    assert.ok("Retry-After" in res.getHeaders());
  });

  void it("detects auth mutation from query string", async () => {
    const middleware = authRateLimitMiddleware({
      store, windowMs: 60000, limit: 5, hourWindowMs: 3600000, hourLimit: 20,
    });
    const req = makeReq({ query: "mutation login($email: String!, $password: String!) { login(email: $email, password: $password) { token } }" });
    const res = makeRes();
    let called = false;

    await new Promise<void>((resolve) => {
      middleware(req, res, () => { called = true; resolve(); });
    });

    assert.ok(called);
    assert.ok("RateLimit-Limit" in res.getHeaders());
  });
});

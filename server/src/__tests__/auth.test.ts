import { describe, it, beforeEach } from "node:test";
import assert from "node:assert";
import jwt from "jsonwebtoken";
import type { PrismaClient } from "@prisma/client";
import { resolveUserId, getUserId } from "../utils/auth";
import { hashApiKey } from "../utils/apiKey";

const JWT_SECRET = "test-jwt-secret-for-auth-tests00";
const APIKEY_PEPPER = "test-api-key-pepper0000000000000";

process.env.JWT_SECRET = JWT_SECRET;
process.env.APIKEY_PEPPER = APIKEY_PEPPER;

interface StubApiKey {
  id: string;
  userId: string;
  revokedAt: Date | null;
  expiresAt: Date | null;
}

let storedKey: StubApiKey | null = null;
let expectedHash: string | null = null;
// JWT auth now looks the user up to enforce existence + tokenVersion. Default to
// an existing user at version 0; tests can set null (deleted) or a different
// version (stale token) to exercise rejection.
let storedUser: { tokenVersion: number } | null = { tokenVersion: 0 };

const fakePrisma = {
  apiKey: {
    findUnique: (args: { where: { hashedKey: string } }): StubApiKey | null => {
      if (args.where.hashedKey === expectedHash) {
        return storedKey;
      }
      return null;
    },
    update: (_args: { where: { id: string }; data: { lastUsedAt: Date } }): Promise<StubApiKey> => {
      return Promise.resolve({ id: "", userId: "", revokedAt: null, expiresAt: null });
    },
  },
  user: {
    findUnique: (_args: { where: { id: string } }): { tokenVersion: number } | null => storedUser,
  },
} as unknown as PrismaClient;

type MockRequest = { get: (name: string) => string | undefined };

function mockRequest(headers: Record<string, string>): MockRequest {
  return {
    get: (name: string): string | undefined => headers[name.toLowerCase()],
  };
}

void describe("resolveUserId", () => {
  beforeEach(() => {
    storedKey = null;
    expectedHash = null;
    storedUser = { tokenVersion: 0 };
  });

  void describe("API key authentication", () => {
    void it("returns the owning userId for a valid API key", async () => {
      const userId = "user-api-key-owner";
      const secret = "lf_live_testvalidkey1234567890ab";
      const hashed = hashApiKey(secret);

      storedKey = { id: "key-1", userId, revokedAt: null, expiresAt: null };
      expectedHash = hashed;

      const result = await resolveUserId(
        mockRequest({ "x-api-key": secret }),
        fakePrisma,
      );

      assert.equal(result.userId, userId);
      assert.equal(result.apiKeyId, "key-1");
    });

    void it("returns userId: null for a revoked key (revokedAt set)", async () => {
      const userId = "user-revoked";
      const secret = "lf_live_revokedkey1234567890abcd";
      const hashed = hashApiKey(secret);

      storedKey = { id: "key-2", userId, revokedAt: new Date("2024-01-01"), expiresAt: null };
      expectedHash = hashed;

      const result = await resolveUserId(
        mockRequest({ "x-api-key": secret }),
        fakePrisma,
      );

      assert.equal(result.userId, null);
      assert.equal(result.apiKeyId, null);
    });

    void it("returns userId: null for an expired key (expiresAt in the past)", async () => {
      const userId = "user-expired";
      const secret = "lf_live_expiredkey1234567890abcd";
      const hashed = hashApiKey(secret);

      storedKey = { id: "key-3", userId, revokedAt: null, expiresAt: new Date("2020-01-01") };
      expectedHash = hashed;

      const result = await resolveUserId(
        mockRequest({ "x-api-key": secret }),
        fakePrisma,
      );

      assert.equal(result.userId, null);
    });

    void it("returns userId: null for an unknown hash (key not found)", async () => {
      const secret = "lf_live_unknownkey1234567890abcd";
      const hashed = hashApiKey(secret);

      storedKey = null;
      expectedHash = hashed;

      const result = await resolveUserId(
        mockRequest({ "x-api-key": secret }),
        fakePrisma,
      );

      assert.equal(result.userId, null);
    });

    void it("supports API key via Authorization: Bearer header", async () => {
      const userId = "user-bearer-key";
      const secret = "lf_live_bearerkey1234567890abcde";
      const hashed = hashApiKey(secret);

      storedKey = { id: "key-4", userId, revokedAt: null, expiresAt: null };
      expectedHash = hashed;

      const result = await resolveUserId(
        mockRequest({ "authorization": `Bearer ${secret}` }),
        fakePrisma,
      );

      assert.equal(result.userId, userId);
      assert.equal(result.apiKeyId, "key-4");
    });
  });

  void describe("JWT authentication", () => {
    void it("returns userId from a valid JWT", async () => {
      const userId = "user-jwt-valid";
      const token = jwt.sign({ userId }, JWT_SECRET, { algorithm: "HS256" });

      const result = await resolveUserId(
        mockRequest({ "authorization": `Bearer ${token}` }),
        fakePrisma,
      );

      assert.equal(result.userId, userId);
      assert.equal(result.apiKeyId, null);
    });

    void it("returns userId: null for an expired JWT", async () => {
      const userId = "user-jwt-expired";
      const token = jwt.sign({ userId }, JWT_SECRET, {
        algorithm: "HS256",
        expiresIn: "-1h",
      });

      const result = await resolveUserId(
        mockRequest({ "authorization": `Bearer ${token}` }),
        fakePrisma,
      );

      assert.equal(result.userId, null);
    });

    void it("handles malformed JWT gracefully", async () => {
      const result = await resolveUserId(
        mockRequest({ "authorization": "Bearer not.a.valid.jwt" }),
        fakePrisma,
      );

      assert.equal(result.userId, null);
    });

    void it("handles JWT without Bearer prefix", async () => {
      const userId = "user-jwt-no-bearer";
      const token = jwt.sign({ userId }, JWT_SECRET, { algorithm: "HS256" });

      const result = await resolveUserId(
        mockRequest({ "authorization": token }),
        fakePrisma,
      );

      assert.equal(result.userId, userId);
    });

    void it("rejects a JWT for a deleted user", async () => {
      const token = jwt.sign({ userId: "user-deleted", tv: 0 }, JWT_SECRET, { algorithm: "HS256" });
      storedUser = null; // user row no longer exists

      const result = await resolveUserId(
        mockRequest({ "authorization": `Bearer ${token}` }),
        fakePrisma,
      );

      assert.equal(result.userId, null);
    });

    void it("rejects a JWT whose tokenVersion is stale (post password-reset)", async () => {
      const token = jwt.sign({ userId: "user-reset", tv: 0 }, JWT_SECRET, { algorithm: "HS256" });
      storedUser = { tokenVersion: 1 }; // version was bumped after the token was issued

      const result = await resolveUserId(
        mockRequest({ "authorization": `Bearer ${token}` }),
        fakePrisma,
      );

      assert.equal(result.userId, null);
    });
  });

  void describe("no credentials", () => {
    void it("returns userId: null when no credentials are provided", async () => {
      const result = await resolveUserId(
        mockRequest({}),
        fakePrisma,
      );

      assert.equal(result.userId, null);
      assert.equal(result.apiKeyId, null);
    });
  });
});

void describe("getUserId", () => {
  void it("returns the userId when it is set", () => {
    const userId = "user-123";
    const result = getUserId({ userId });
    assert.equal(result, userId);
  });

  void it("throws when userId is null and throwErrors=true (default)", () => {
    assert.throws(
      () => getUserId({ userId: null }),
      { message: "You need to be authenticated." },
    );
  });

  void it("returns null when userId is null and throwErrors=false", () => {
    const result = getUserId({ userId: null }, false);
    assert.equal(result, null);
  });
});

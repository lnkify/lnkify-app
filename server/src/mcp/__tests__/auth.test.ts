import { describe, it, beforeEach } from "node:test";
import assert from "node:assert";
import { getMcpAuthInfo } from "../auth";

const JWT_SECRET = "test-jwt-secret-for-mcp-auth0000";
process.env.JWT_SECRET = JWT_SECRET;
process.env.APIKEY_PEPPER = "test-pepper000000000000000000000";

import jwt from "jsonwebtoken";
import { hashApiKey } from "../../utils/apiKey";

interface StubApiKey {
  id: string;
  userId: string;
  revokedAt: Date | null;
  expiresAt: Date | null;
}

let storedKey: StubApiKey | null = null;
let expectedHash: string | null = null;

const fakePrisma = {
  apiKey: {
    findUnique: (args: { where: { hashedKey: string } }): StubApiKey | null => {
      if (args.where.hashedKey === expectedHash) {
        return storedKey;
      }
      return null;
    },
    update: () => Promise.resolve({ id: "", userId: "", revokedAt: null, expiresAt: null }),
  },
  // JWT auth now verifies the user exists and tokenVersion matches.
  user: {
    findUnique: (): { tokenVersion: number } => ({ tokenVersion: 0 }),
  },
} as unknown as import("@prisma/client").PrismaClient;

function mockRequest(headers: Record<string, string>): { get: (name: string) => string | undefined } {
  return {
    get: (name: string): string | undefined => headers[name.toLowerCase()],
  };
}

void describe("mcpAuth", () => {
  void describe("getMcpAuthInfo", () => {
    beforeEach(() => {
      storedKey = null;
      expectedHash = null;
    });

    void it("returns null when no credentials", async () => {
      const result = await getMcpAuthInfo(mockRequest({}), fakePrisma);
      assert.equal(result, null);
    });

    void it("returns userId for valid API key", async () => {
      const userId = "user-mcp-test";
      const secret = "lf_live_mcptestkey1234567890abcd";
      const hashed = hashApiKey(secret);
      storedKey = { id: "mcp-key", userId, revokedAt: null, expiresAt: null };
      expectedHash = hashed;

      const result = await getMcpAuthInfo(mockRequest({ "x-api-key": secret }), fakePrisma);
      assert.equal(result?.userId, userId);
      assert.equal(result?.apiKeyId, "mcp-key");
    });

    void it("returns null for revoked key", async () => {
      const userId = "user-revoked-mcp";
      const secret = "lf_live_revokedmcptest1234567890";
      const hashed = hashApiKey(secret);
      storedKey = { id: "revoked-key", userId, revokedAt: new Date(), expiresAt: null };
      expectedHash = hashed;

      const result = await getMcpAuthInfo(mockRequest({ "x-api-key": secret }), fakePrisma);
      assert.equal(result, null);
    });

    void it("returns userId for valid JWT", async () => {
      const userId = "user-jwt-mcp";
      const token = jwt.sign({ userId }, JWT_SECRET, { algorithm: "HS256" });

      const result = await getMcpAuthInfo(mockRequest({ "authorization": `Bearer ${token}` }), fakePrisma);
      assert.equal(result?.userId, userId);
    });
  });
});

/* eslint-disable @typescript-eslint/require-await -- async test-double methods return Promises without awaiting */
process.env.JWT_SECRET = process.env.JWT_SECRET ?? "test-jwt-secret-at-least-32-characters-long!!";

import { describe, it } from "node:test";
import assert from "node:assert";
import signupResolvers from "../signup/signup";

// The signup resolver creates the User and their FREE Subscription inside one
// prisma.$transaction, so a subscription failure must roll the user back rather
// than leave an orphaned account (§9).

const signup = (signupResolvers.Mutation as { signup: (p: unknown, a: unknown, c: unknown) => Promise<unknown> }).signup;

const validArgs = { name: "Test User", email: "atomic@example.com", password: "password1" };

void describe("signup atomicity", () => {
  void it("rolls back the user when the subscription create fails", async () => {
    let userCreated = false;
    let committed = false;
    const ctx = {
      getUserId: () => null,
      prisma: {
        // A faithful stub: the callback runs against tx; if it throws, the
        // transaction rejects and nothing is committed.
        $transaction: async (cb: (tx: unknown) => Promise<unknown>) => {
          const tx = {
            user: { create: async () => { userCreated = true; return { id: "u1", tokenVersion: 0 }; } },
            subscription: { create: async () => { throw new Error("subscription insert failed"); } },
          };
          const result = await cb(tx);
          committed = true; // only reached if the callback resolved
          return result;
        },
        user: { findUnique: async () => { throw new Error("should not fetch full user after rollback"); } },
      },
    };

    await assert.rejects(
      () => signup(undefined, validArgs, ctx),
      /subscription insert failed/,
    );
    assert.equal(userCreated, true, "user.create was attempted inside the tx");
    assert.equal(committed, false, "transaction did NOT commit — user rolled back");
  });

  void it("commits both rows and returns a token on success", async () => {
    let subCreated = false;
    const ctx = {
      getUserId: () => null,
      prisma: {
        $transaction: async (cb: (tx: unknown) => Promise<unknown>) => {
          const tx = {
            user: { create: async () => ({ id: "u1", tokenVersion: 0 }) },
            subscription: { create: async () => { subCreated = true; return {}; } },
          };
          return cb(tx);
        },
        user: {
          findUnique: async () => ({ id: "u1", name: "Test User", email: "atomic@example.com", createdAt: new Date(), updatedAt: new Date() }),
        },
      },
    };

    const res = (await signup(undefined, validArgs, ctx)) as { token: string; user: { id: string } };
    assert.ok(res.token, "returns an auth token");
    assert.equal(res.user.id, "u1");
    assert.equal(subCreated, true, "FREE subscription created in the same tx");
  });
});

import { describe, it } from "node:test";
import assert from "node:assert";
import bcrypt from "bcryptjs";
import type { GraphQLResolveInfo } from "graphql";
import { Prisma, type PrismaClient } from "@prisma/client";
import type { Context } from "../../../context";

process.env.JWT_SECRET = "test-jwt-secret00000000000000000";
process.env.APIKEY_PEPPER = "test-pepper000000000000000000000";
process.env.DATABASE_URL = "postgresql://test";

import loginResolvers from "../login/login";
import signupResolvers from "../signup/signup";
import resetPasswordResolvers from "../resetPassword/resetPassword";
import userLnkifyResolvers from "../lnkify/index";
import createLnkifyResolvers from "../../Lnkify/createLnkify/index";
import hitResolvers from "../../hit/hit/hit";

async function resolve<T>(
  fn: T,
  parent: unknown,
  args: unknown,
  ctx: Context,
  info: GraphQLResolveInfo,
): Promise<unknown> {
  const untyped = fn as (p: unknown, a: unknown, c: Context, i: GraphQLResolveInfo) => unknown;
  const result = untyped(parent, args, ctx, info);
  return result instanceof Promise ? result : Promise.resolve(result);
}

interface UserRecord {
  id: string;
  email: string;
  name: string;
  password: string;
  tokenVersion?: number;
}

interface LnkifyRecord {
  id: string;
  lnkify: string;
  target: string;
  userId: string | null;
  title: string | null;
  enableTracking: boolean;
  hitCount: number;
}

interface HitRecord {
  id: string;
  lnkifyId: string;
}

interface SubscriptionRecord {
  id: string;
  userId: string;
  plan: string;
  status: string;
  anchorDay: number;
}

interface TestStores {
  users: UserRecord[];
  lnkifies: LnkifyRecord[];
  hits: HitRecord[];
  subscriptions: SubscriptionRecord[];
}

function buildFakePrisma(stores: TestStores) {
  const fake: Record<string, unknown> = {
    user: {
      findUnique: ({ where }: { where: { email?: string; id?: string } }) => {
        if (where.email) return stores.users.find((u) => u.email === where.email) ?? null;
        if (where.id) return stores.users.find((u) => u.id === where.id) ?? null;
        return null;
      },
      create: ({ data }: { data: { name: string; email: string; password: string } }) => {
        // The DB unique constraint is authoritative; signup now relies on a
        // P2002 from create rather than a pre-check, so emulate that here.
        if (stores.users.some((u) => u.email === data.email)) {
          throw new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
            code: "P2002",
            clientVersion: "test",
          });
        }
        const record: UserRecord = {
          id: `user_${stores.users.length}_${Date.now()}`,
          tokenVersion: 0,
          ...data,
        };
        stores.users.push(record);
        return record;
      },
      update: ({ where, data }: { where: { id: string }; data: { password?: string; tokenVersion?: { increment: number } } }) => {
        const user = stores.users.find((u) => u.id === where.id);
        if (user) {
          if (data.password !== undefined) user.password = data.password;
          if (data.tokenVersion) user.tokenVersion = (user.tokenVersion ?? 0) + data.tokenVersion.increment;
        }
        return user ?? null;
      },
    },
    lnkify: {
      findMany: ({ where }: { where: { userId: string } }) => {
        return stores.lnkifies.filter((l) => l.userId === where.userId);
      },
      findUnique: ({
        where,
        select,
      }: {
        where: { id?: string; lnkify?: string };
        select?: { userId?: boolean };
      }) => {
        let match: LnkifyRecord | undefined;
        if (where.id) match = stores.lnkifies.find((l) => l.id === where.id);
        else if (where.lnkify) match = stores.lnkifies.find((l) => l.lnkify === where.lnkify);
        if (!match) return null;
        if (select?.userId) return { userId: match.userId };
        return match;
      },
      count: ({ where }: { where: { lnkify: string } }) => {
        return stores.lnkifies.filter((l) => l.lnkify === where.lnkify).length;
      },
      create: ({
        data,
      }: {
        data: {
          lnkify: string;
          target: string;
          userId: string | null;
          title: string | null;
          enableTracking: boolean;
        };
      }) => {
        const record: LnkifyRecord = {
          id: `lnkify_${stores.lnkifies.length}_${Date.now()}`,
          ...data,
          hitCount: 0,
        };
        stores.lnkifies.push(record);
        return record;
      },
    },
    hits: {
      findUnique: ({ where }: { where: { id: string } }) => {
        return stores.hits.find((h) => h.id === where.id) ?? null;
      },
    },
    subscription: {
      create: ({
        data,
      }: {
        data: { userId: string; plan: string; status: string; anchorDay: number };
      }) => {
        const record: SubscriptionRecord = {
          id: `sub_${stores.subscriptions.length}_${Date.now()}`,
          ...data,
        };
        stores.subscriptions.push(record);
        return Promise.resolve(record);
      },
      findFirst: ({ where }: { where: { userId?: string } }) => {
        if (where.userId)
          return stores.subscriptions.find((s) => s.userId === where.userId) ?? null;
        return null;
      },
      findMany: ({ where }: { where?: { userId?: string } }) => {
        if (where?.userId)
          return stores.subscriptions.filter((s) => s.userId === where.userId);
        return [...stores.subscriptions];
      },
    },
  };
  // signup now creates user + FREE subscription inside one transaction; run the
  // callback against the same fake so both writes hit the shared stores.
  fake.$transaction = (cb: (tx: unknown) => unknown) => Promise.resolve(cb(fake));
  return fake as unknown as PrismaClient;
}

function buildCtx(userId: string | null, stores: TestStores): Context {
  return {
    request: {} as Context["request"],
    prisma: buildFakePrisma(stores),
    userId,
    apiKeyId: null,
    jti: null,
    getUserId: (ctx: Context, throwErrors = true): string | null => {
      if (ctx.userId) return ctx.userId;
      if (throwErrors) throw new Error("You need to be authenticated.");
      return null;
    },
    rateLimitStore: {
      hit: () =>
        Promise.resolve({ allowed: true, remaining: 100, resetAt: Date.now() + 60000 }),
    },
    redis: null,
    entitlements: null,
  };
}

const emptyInfo = {} as GraphQLResolveInfo;
const emptyParent = {} as Record<string, never>;

void describe("login", () => {
  void it("returns token and user for valid credentials", async () => {
    const plainPassword = "password123";
    const hashedPassword = bcrypt.hashSync(plainPassword, 12);
    const stores: TestStores = {
      users: [
        { id: "user-1", email: "test@example.com", name: "Test", password: hashedPassword },
      ],
      lnkifies: [],
      hits: [],
      subscriptions: [],
    };
    const ctx = buildCtx(null, stores);

    const result = (await resolve(
      loginResolvers.Mutation!.login!,
      emptyParent,
      { email: "test@example.com", password: plainPassword },
      ctx,
      emptyInfo,
    )) as { token: string; user: UserRecord };

    assert.ok(result.token);
    assert.equal(result.user.email, "test@example.com");
    assert.equal(result.user.id, "user-1");
  });

  void it("returns error for incorrect password", async () => {
    const plainPassword = "password123";
    const hashedPassword = bcrypt.hashSync(plainPassword, 12);
    const stores: TestStores = {
      users: [
        { id: "user-1", email: "test@example.com", name: "Test", password: hashedPassword },
      ],
      lnkifies: [],
      hits: [],
      subscriptions: [],
    };
    const ctx = buildCtx(null, stores);

    await assert.rejects(
      () =>
        resolve(
          loginResolvers.Mutation!.login!,
          emptyParent,
          { email: "test@example.com", password: "wrongpassword" },
          ctx,
          emptyInfo,
        ),
      /Invalid credentials/,
    );
  });

  void it("returns error for non-existent email", async () => {
    const stores: TestStores = { users: [], lnkifies: [], hits: [], subscriptions: [] };
    const ctx = buildCtx(null, stores);

    await assert.rejects(
      () =>
        resolve(
          loginResolvers.Mutation!.login!,
          emptyParent,
          { email: "nobody@example.com", password: "anything" },
          ctx,
          emptyInfo,
        ),
      /Invalid credentials/,
    );
  });

  void it("rejects missing email or password", async () => {
    const stores: TestStores = { users: [], lnkifies: [], hits: [], subscriptions: [] };
    const ctx = buildCtx(null, stores);

    await assert.rejects(
      () =>
        resolve(
          loginResolvers.Mutation!.login!,
          emptyParent,
          { email: undefined, password: undefined },
          ctx,
          emptyInfo,
        ),
      { message: /email|password|Email/i },
    );
  });
});

void describe("signup", () => {
  void it("creates user and returns token", async () => {
    const stores: TestStores = { users: [], lnkifies: [], hits: [], subscriptions: [] };
    const ctx = buildCtx(null, stores);

    const result = (await resolve(
      signupResolvers.Mutation!.signup!,
      emptyParent,
      { name: "Test User", email: "new@example.com", password: "password123" },
      ctx,
      emptyInfo,
    )) as { token: string; user: UserRecord };

    assert.ok(result.token);
    assert.equal(result.user.email, "new@example.com");
    assert.equal(result.user.name, "Test User");
    assert.equal(stores.users.length, 1);
  });

  void it("rejects duplicate email", async () => {
    const stores: TestStores = {
      users: [
        { id: "u1", email: "exists@example.com", name: "Existing", password: "hashed" },
      ],
      lnkifies: [],
      hits: [],
      subscriptions: [],
    };
    const ctx = buildCtx(null, stores);

    await assert.rejects(
      () =>
        resolve(
          signupResolvers.Mutation!.signup!,
          emptyParent,
          { name: "New", email: "exists@example.com", password: "password123" },
          ctx,
          emptyInfo,
        ),
      /Unable to create account/,
    );
  });

  void it("rejects short password", async () => {
    const stores: TestStores = { users: [], lnkifies: [], hits: [], subscriptions: [] };
    const ctx = buildCtx(null, stores);

    await assert.rejects(
      () =>
        resolve(
          signupResolvers.Mutation!.signup!,
          emptyParent,
          { name: "Test", email: "test@example.com", password: "short1" },
          ctx,
          emptyInfo,
        ),
      /must be at least 8/,
    );
  });

  void it("rejects password without a number", async () => {
    const stores: TestStores = { users: [], lnkifies: [], hits: [], subscriptions: [] };
    const ctx = buildCtx(null, stores);

    await assert.rejects(
      () =>
        resolve(
          signupResolvers.Mutation!.signup!,
          emptyParent,
          { name: "Test", email: "test@example.com", password: "longenough" },
          ctx,
          emptyInfo,
        ),
      /must contain at least one number/,
    );
  });

  void it("stores hashed password not plaintext", async () => {
    const stores: TestStores = { users: [], lnkifies: [], hits: [], subscriptions: [] };
    const ctx = buildCtx(null, stores);
    const plainPassword = "secure1234";

    await resolve(
      signupResolvers.Mutation!.signup!,
      emptyParent,
      { name: "Test", email: "test@example.com", password: plainPassword },
      ctx,
      emptyInfo,
    );

    const storedUser = stores.users[0]!;
    assert.notEqual(storedUser.password, plainPassword);
    assert.ok(bcrypt.compareSync(plainPassword, storedUser.password));
  });

  void it("rejects an invalid email format", async () => {
    const stores: TestStores = { users: [], lnkifies: [], hits: [], subscriptions: [] };
    const ctx = buildCtx(null, stores);

    await assert.rejects(
      () =>
        resolve(
          signupResolvers.Mutation!.signup!,
          emptyParent,
          { name: "Test", email: "not-an-email", password: "password123" },
          ctx,
          emptyInfo,
        ),
      /valid email/,
    );
  });

  void it("normalizes email to lowercase and trims it", async () => {
    const stores: TestStores = { users: [], lnkifies: [], hits: [], subscriptions: [] };
    const ctx = buildCtx(null, stores);

    const result = (await resolve(
      signupResolvers.Mutation!.signup!,
      emptyParent,
      { name: "  Spacey  ", email: "  MixedCase@Example.COM ", password: "password123" },
      ctx,
      emptyInfo,
    )) as { token: string; user: UserRecord };

    assert.equal(result.user.email, "mixedcase@example.com");
    assert.equal(result.user.name, "Spacey");
  });
});

void describe("resetPassword", () => {
  void it("resets password with valid old password", async () => {
    const oldPlain = "oldPass123";
    const newPlain = "newPass456";
    const hashedOld = bcrypt.hashSync(oldPlain, 12);
    const stores: TestStores = {
      users: [
        { id: "user-1", email: "test@example.com", name: "Test", password: hashedOld },
      ],
      lnkifies: [],
      hits: [],
      subscriptions: [],
    };
    const ctx = buildCtx("user-1", stores);

    const result = (await resolve(
      resetPasswordResolvers.Mutation!.resetPassword!,
      emptyParent,
      { oldPassword: oldPlain, newPassword: newPlain },
      ctx,
      emptyInfo,
    )) as { token: string; user: UserRecord };

    assert.ok(result.token);
    assert.equal(result.user.id, "user-1");
    assert.ok(bcrypt.compareSync(newPlain, stores.users[0]!.password));
  });

  void it("rejects wrong old password", async () => {
    const oldPlain = "correctOld1";
    const hashedOld = bcrypt.hashSync(oldPlain, 12);
    const stores: TestStores = {
      users: [
        { id: "user-1", email: "test@example.com", name: "Test", password: hashedOld },
      ],
      lnkifies: [],
      hits: [],
      subscriptions: [],
    };
    const ctx = buildCtx("user-1", stores);

    await assert.rejects(
      () =>
        resolve(
          resetPasswordResolvers.Mutation!.resetPassword!,
          emptyParent,
          { oldPassword: "wrongOld1", newPassword: "newPass456" },
          ctx,
          emptyInfo,
        ),
      /Invalid credentials/,
    );
  });

  void it("requires authentication", async () => {
    const stores: TestStores = { users: [], lnkifies: [], hits: [], subscriptions: [] };
    const ctx = buildCtx(null, stores);

    await assert.rejects(
      () =>
        resolve(
          resetPasswordResolvers.Mutation!.resetPassword!,
          emptyParent,
          { oldPassword: "x", newPassword: "y" },
          ctx,
          emptyInfo,
        ),
      /You need to be authenticated/,
    );
  });

  void it("returns error for non-existent user id", async () => {
    const stores: TestStores = { users: [], lnkifies: [], hits: [], subscriptions: [] };
    const ctx = buildCtx("nonexistent-user", stores);

    await assert.rejects(
      () =>
        resolve(
          resetPasswordResolvers.Mutation!.resetPassword!,
          emptyParent,
          { oldPassword: "a", newPassword: "b" },
          ctx,
          emptyInfo,
        ),
      /Invalid credentials/,
    );
  });
});

void describe("createLnkify", () => {
  void it("authenticated user creates link with generated slug", async () => {
    const stores: TestStores = { users: [], lnkifies: [], hits: [], subscriptions: [] };
    const ctx = buildCtx("user-1", stores);

    const result = (await resolve(
      createLnkifyResolvers.Mutation!.createLnkify!,
      emptyParent,
      { target: "https://example.com" },
      ctx,
      emptyInfo,
    )) as string;

    assert.equal(typeof result, "string");
    assert.ok(result.length > 0);
    assert.equal(stores.lnkifies.length, 1);
    assert.equal(stores.lnkifies[0]!.userId, "user-1");
    assert.equal(stores.lnkifies[0]!.target, "https://example.com");
  });

  void it("authenticated user creates link with custom slug", async () => {
    const stores: TestStores = { users: [], lnkifies: [], hits: [], subscriptions: [] };
    const ctx = buildCtx("user-1", stores);

    const result = (await resolve(
      createLnkifyResolvers.Mutation!.createLnkify!,
      emptyParent,
      { target: "https://example.com", lnkify: "my-custom-slug" },
      ctx,
      emptyInfo,
    )) as string;

    assert.equal(result, "my-custom-slug");
    assert.equal(stores.lnkifies[0]!.lnkify, "my-custom-slug");
  });

  void it("authenticated user with duplicate slug gets error", async () => {
    const stores: TestStores = {
      users: [],
      lnkifies: [
        {
          id: "l1",
          lnkify: "taken",
          target: "https://a.com",
          userId: "user-2",
          title: null,
          enableTracking: false,
          hitCount: 0,
        },
      ],
      hits: [],
      subscriptions: [],
    };
    const ctx = buildCtx("user-1", stores);

    await assert.rejects(
      () =>
        resolve(
          createLnkifyResolvers.Mutation!.createLnkify!,
          emptyParent,
          { target: "https://example.com", lnkify: "taken" },
          ctx,
          emptyInfo,
        ),
      /already exists/,
    );
  });

  void it("anonymous user creates link", async () => {
    const stores: TestStores = { users: [], lnkifies: [], hits: [], subscriptions: [] };
    const ctx = buildCtx(null, stores);

    const result = (await resolve(
      createLnkifyResolvers.Mutation!.createLnkify!,
      emptyParent,
      { target: "https://example.com" },
      ctx,
      emptyInfo,
    )) as string;

    assert.equal(typeof result, "string");
    assert.ok(result.length > 0);
    assert.equal(stores.lnkifies[0]!.userId, null);
    assert.equal(stores.lnkifies[0]!.enableTracking, false);
  });

  void it("rejects invalid target URL", async () => {
    const stores: TestStores = { users: [], lnkifies: [], hits: [], subscriptions: [] };
    const ctx = buildCtx("user-1", stores);

    await assert.rejects(
      () =>
        resolve(
          createLnkifyResolvers.Mutation!.createLnkify!,
          emptyParent,
          { target: "not-a-valid-url" },
          ctx,
          emptyInfo,
        ),
      /Target must be a valid URL/,
    );
  });

  void it("rejects non-http target URL", async () => {
    const stores: TestStores = { users: [], lnkifies: [], hits: [], subscriptions: [] };
    const ctx = buildCtx("user-1", stores);

    await assert.rejects(
      () =>
        resolve(
          createLnkifyResolvers.Mutation!.createLnkify!,
          emptyParent,
          { target: "ftp://example.com" },
          ctx,
          emptyInfo,
        ),
      /Only http and https URLs are allowed/,
    );
  });

  void it("rejects invalid custom slug format", async () => {
    const stores: TestStores = { users: [], lnkifies: [], hits: [], subscriptions: [] };
    const ctx = buildCtx("user-1", stores);

    await assert.rejects(
      () =>
        resolve(
          createLnkifyResolvers.Mutation!.createLnkify!,
          emptyParent,
          { target: "https://example.com", lnkify: "slug with spaces" },
          ctx,
          emptyInfo,
        ),
      /Slug may only contain/,
    );
  });

  void it("rejects reserved slug", async () => {
    const stores: TestStores = { users: [], lnkifies: [], hits: [], subscriptions: [] };
    const ctx = buildCtx("user-1", stores);

    await assert.rejects(
      () =>
        resolve(
          createLnkifyResolvers.Mutation!.createLnkify!,
          emptyParent,
          { target: "https://example.com", lnkify: "graphql" },
          ctx,
          emptyInfo,
        ),
      /slug is reserved/,
    );
  });
});

void describe("getLnkifyInfo", () => {
  void it("returns link details for own link", async () => {
    const stores: TestStores = {
      users: [],
      lnkifies: [
        {
          id: "l1",
          lnkify: "slug1",
          target: "https://a.com",
          userId: "user-1",
          title: null,
          enableTracking: false,
          hitCount: 0,
        },
      ],
      hits: [],
      subscriptions: [],
    };
    const ctx = buildCtx("user-1", stores);

    const result = (await resolve(
      userLnkifyResolvers.Query!.getLnkifyInfo!,
      emptyParent,
      { id: "l1" },
      ctx,
      emptyInfo,
    )) as LnkifyRecord;

    assert.equal(result.id, "l1");
    assert.equal(result.userId, "user-1");
  });

  void it("returns error for another user's link", async () => {
    const stores: TestStores = {
      users: [],
      lnkifies: [
        {
          id: "l1",
          lnkify: "slug1",
          target: "https://a.com",
          userId: "user-2",
          title: null,
          enableTracking: false,
          hitCount: 0,
        },
      ],
      hits: [],
      subscriptions: [],
    };
    const ctx = buildCtx("user-1", stores);

    await assert.rejects(
      () =>
        resolve(
          userLnkifyResolvers.Query!.getLnkifyInfo!,
          emptyParent,
          { id: "l1" },
          ctx,
          emptyInfo,
        ),
      /Not authenticated to view this lnkify/,
    );
  });

  void it("returns error for non-existent link", async () => {
    const stores: TestStores = { users: [], lnkifies: [], hits: [], subscriptions: [] };
    const ctx = buildCtx("user-1", stores);

    await assert.rejects(
      () =>
        resolve(
          userLnkifyResolvers.Query!.getLnkifyInfo!,
          emptyParent,
          { id: "nonexistent" },
          ctx,
          emptyInfo,
        ),
      /Not authenticated to view this lnkify/,
    );
  });

  void it("throws when not authenticated", async () => {
    const stores: TestStores = { users: [], lnkifies: [], hits: [], subscriptions: [] };
    const ctx = buildCtx(null, stores);

    await assert.rejects(
      () =>
        resolve(
          userLnkifyResolvers.Query!.getLnkifyInfo!,
          emptyParent,
          { id: "l1" },
          ctx,
          emptyInfo,
        ),
      /You need to be authenticated/,
    );
  });
});

void describe("hit", () => {
  void it("authenticated owner can view hit", async () => {
    const stores: TestStores = {
      users: [],
      lnkifies: [
        {
          id: "l1",
          lnkify: "slug1",
          target: "https://a.com",
          userId: "user-1",
          title: null,
          enableTracking: false,
          hitCount: 0,
        },
      ],
      hits: [{ id: "hit-1", lnkifyId: "l1" }], subscriptions: [],
    };
    const ctx = buildCtx("user-1", stores);

    const result = (await resolve(
      hitResolvers.Query!.hit!,
      emptyParent,
      { id: "hit-1" },
      ctx,
      emptyInfo,
    )) as HitRecord;

    assert.equal(result.id, "hit-1");
    assert.equal(result.lnkifyId, "l1");
  });

  void it("non-owner gets authorization error", async () => {
    const stores: TestStores = {
      users: [],
      lnkifies: [
        {
          id: "l1",
          lnkify: "slug1",
          target: "https://a.com",
          userId: "user-2",
          title: null,
          enableTracking: false,
          hitCount: 0,
        },
      ],
      hits: [{ id: "hit-1", lnkifyId: "l1" }], subscriptions: [],
    };
    const ctx = buildCtx("user-1", stores);

    await assert.rejects(
      () =>
        resolve(hitResolvers.Query!.hit!, emptyParent, { id: "hit-1" }, ctx, emptyInfo),
      /Not authorized/,
    );
  });

  void it("non-existent hit returns error", async () => {
    const stores: TestStores = { users: [], lnkifies: [], hits: [], subscriptions: [] };
    const ctx = buildCtx("user-1", stores);

    await assert.rejects(
      () =>
        resolve(
          hitResolvers.Query!.hit!,
          emptyParent,
          { id: "nonexistent" },
          ctx,
          emptyInfo,
        ),
      /Hit not found/,
    );
  });

  void it("unauthenticated access returns error", async () => {
    const stores: TestStores = { users: [], lnkifies: [], hits: [], subscriptions: [] };
    const ctx = buildCtx(null, stores);

    await assert.rejects(
      () =>
        resolve(hitResolvers.Query!.hit!, emptyParent, { id: "any-hit" }, ctx, emptyInfo),
      /You need to be authenticated/,
    );
  });
});

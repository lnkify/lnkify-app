import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { PrismaClient } from "@prisma/client";
import { Prisma } from "@prisma/client";
import type { RateLimitStore } from "../../utils/rateLimit/store";
import type { RequestHandlerExtra } from "@modelcontextprotocol/sdk/shared/protocol.js";
import type { ServerRequest, ServerNotification } from "@modelcontextprotocol/sdk/types.js";
import { createRandomLnkify, isDuplicateLnkify } from "../../helpers";
import { type StorageAdapter, idempotentHandler } from "@reaatech/idempotency-middleware";
import { registerToolInfo } from "../llms";
import { defineTool } from "./defineTool";
import { mapWithConcurrency, BULK_CONCURRENCY } from "../../utils/concurrency";
import { slugCache } from "../../utils/slugCache";
import { env } from "../../utils/env";
import { getRedis } from "../../utils/redis";
import { reserveQuota, releaseQuota, loadSubscription, getEntitlements, entitlementsOf, effectivePlan, isBillingEnforce, proactiveRefill } from "../../billing/quota";
import { type Entitlements } from "../../billing/entitlements";

import { fireEvent } from "../../utils/webhookDelivery";
import { bioPageSlugSchema, targetUrlSchema, bioLinkUrlSchema, customSlugSchema } from "../../validation";
import { parseRules } from "../../api/Lnkify/lnkify/ext/rules";
import { generateQRCode } from "../../utils/qrCode";
import {
  ListLnkifiesShape,
  GetLnkifyShape,
  CreateLnkifyShape,
  UpdateLnkifiesShape,
  DeleteLnkifiesShape,
  GetHitStatsShape,
  GetQRCodeShape,
  AddDomainShape,
  VerifyDomainShape,
  ListDomainsShape,
  DeleteDomainShape,
  CreateWebhookShape,
  ListWebhooksShape,
  DeleteWebhookShape,
  CreateBioPageShape,
  AddBioLinkShape,
  ListBioPagesShape,
  GetSubscriptionInput,
  GetUsageInput,
} from "../schemas";
import { validateWebhookUrl } from "../../utils/webhookDelivery";
import crypto from "crypto";

type McpExtra = RequestHandlerExtra<ServerRequest, ServerNotification>;

interface CreateRuleInput {
  type: "country" | "device" | "time";
  value: string;
  target: string;
}

interface CreateInputWithOptional {
  target: string;
  slug: string | undefined;
  userId: string | null;
  domainId: string | undefined;
  rules: CreateRuleInput[] | undefined;
}

interface UpdateItem {
  id: string;
  target?: string | undefined;
  title?: string | undefined;
  enableTracking?: boolean | undefined;
}

interface UpdateInput {
  userId: string;
  inputs: UpdateItem[];
}

interface DeleteInput {
  userId: string;
  ids: string[];
}

// Thrown by getUserId. Carries a deliberately user-facing message so
// safeToolError can surface it instead of masking it — no string allow-list.
class UnauthenticatedError extends Error {
  constructor(message = "Not authenticated") {
    super(message);
    this.name = "UnauthenticatedError";
  }
}

function getUserId(extra: McpExtra): string {
  const userId = extra.authInfo?.extra?.userId;
  if (typeof userId !== "string") throw new UnauthenticatedError();
  return userId;
}

function getUserIdMaybe(extra: McpExtra): string | null {
  const userId = extra.authInfo?.extra?.userId;
  return typeof userId === "string" ? userId : null;
}

// Entitlements for a user, treating a missing subscription row as Free (not an
// unlimited bypass). Used by every plan-gated MCP tool.
async function entitlementsFor(prisma: PrismaClient, userId: string): Promise<Entitlements> {
  return entitlementsOf(await loadSubscription(prisma, userId));
}

/**
 * Per the MCP spec, `_meta` rides at the JSON-RPC params level and is surfaced to
 * handlers as `extra._meta` — NOT inside the tool arguments. Narrow it safely:
 * it is typed loosely (Record<string, unknown>).
 */
function getIdempotencyKey(extra: McpExtra): string | undefined {
  const key = extra._meta?.idempotencyKey;
  return typeof key === "string" ? key : undefined;
}

// Namespace the client-supplied idempotency key by user + tool so two different
// users (or the same user calling different tools) with an identical raw key
// cannot read each other's cached results.
function scopedIdemKey(userId: string | null, tool: string, rawKey: string): string {
  return crypto.createHash("sha256").update(`${userId ?? "anon"}:${tool}:${rawKey}`).digest("hex");
}

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 200;

// Bounded cursor pagination clause for list tools, so a large account can't force
// an unbounded findMany into memory. Cursor is the id of the last item returned.
function pageArgs(args: { limit?: number | undefined; cursor?: string | undefined }): {
  take: number;
  orderBy: { id: "asc" };
  skip?: number;
  cursor?: { id: string };
} {
  const take = Math.min(args.limit ?? DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE);
  return {
    take,
    orderBy: { id: "asc" },
    ...(args.cursor ? { skip: 1, cursor: { id: args.cursor } } : {}),
  };
}

async function doCreateLnkify(
  prisma: PrismaClient,
  target: string,
  slugArg: string | undefined,
  userId: string | null,
  domainId: string | undefined,
  rules: CreateRuleInput[] | undefined,
): Promise<Record<string, unknown>> {
  if (domainId) {
    const domain = await prisma.domain.findUnique({ where: { id: domainId } });
    if (!domain || domain.userId !== userId) {
      return { error: "Domain not found or not owned by you" };
    }
    if (!domain.verified) {
      return { error: "Domain must be verified before linking" };
    }
  }
  let parsedRules: CreateRuleInput[] | null = null;
  if (rules && rules.length > 0) {
    try {
      parsedRules = parseRules(rules);
    } catch (err: unknown) {
      return { error: err instanceof Error ? err.message : "Invalid rules" };
    }
  }

  if (slugArg) {
    if (await isDuplicateLnkify(prisma, slugArg, domainId ?? null)) {
      return { error: "Slug already exists" };
    }
    try {
      const lnkify = await prisma.lnkify.create({
        data: {
          target,
          lnkify: slugArg,
          userId,
          enableTracking: true,
          ...(domainId ? { domainId } : {}),
          ...(userId && parsedRules ? { rules: parsedRules as unknown as Prisma.InputJsonValue } : {}),
        },
      });
      return lnkify;
    } catch (err: unknown) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        return { error: "Slug already exists" };
      }
      throw err;
    }
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    const slug = await createRandomLnkify(prisma, 7, domainId ?? null);
    try {
      const lnkify = await prisma.lnkify.create({
        data: {
          target,
          lnkify: slug,
          userId,
          enableTracking: true,
          ...(domainId ? { domainId } : {}),
          ...(userId && parsedRules ? { rules: parsedRules as unknown as Prisma.InputJsonValue } : {}),
        },
      });
      return lnkify;
    } catch (err: unknown) {
      if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")) {
        throw err;
      }
    }
  }
  return { error: "Failed to generate unique slug after multiple attempts" };
}

function hasError(result: unknown): result is Record<string, unknown> & { error: string } {
  return (
    typeof result === "object" &&
    result !== null &&
    "error" in result &&
    typeof (result as Record<string, unknown>).error === "string"
  );
}

function toolError(message: string): { content: { type: "text"; text: string }[]; isError: true } {
  return {
    content: [{ type: "text" as const, text: JSON.stringify({ error: message }) }],
    isError: true,
  };
}

function toolOk(value: unknown): { content: { type: "text"; text: string }[] } {
  return { content: [{ type: "text" as const, text: JSON.stringify(value) }] };
}

// Client-facing error for UNEXPECTED (thrown) failures. defineTool already logs
// the full error server-side, so here we mask Prisma/DNS/network internals and
// return a generic message. Errors that are deliberately user-facing carry a
// marker type (UnauthenticatedError) and are surfaced verbatim — no fragile
// string matching. Explicitly-handled cases still use toolError directly.
function safeToolError(err: unknown): { content: { type: "text"; text: string }[]; isError: true } {
  if (err instanceof UnauthenticatedError) return toolError(err.message);
  return toolError("Internal error. Please try again or contact support.");
}

export function registerLnkifyTools(
  server: McpServer,
  prisma: PrismaClient,
  _rateLimitStore: RateLimitStore,
  idempotencyAdapter: StorageAdapter,
): void {
  // Idempotent across every session/replica when backed by Redis; in-memory
  // otherwise. connect() is idempotent and a no-op for the Redis adapter.
  void idempotencyAdapter.connect().catch(() => {});

  // Effects surface soft failures (quota/validation/not-found) as a returned
  // { error } value rather than a throw. The middleware caches every returned
  // value for 24h by default, so without this a retried idempotency key would
  // replay a stale "limit reached" long after the user upgraded or fixed the
  // cause. Only cache successful results; let failures be re-attempted.
  const idemConfig = {
    shouldCache: (response: unknown): boolean =>
      !(
        typeof response === "object" &&
        response !== null &&
        "error" in response &&
        Boolean((response as { error?: unknown }).error)
      ),
  };

  // Reserve quota → create → proactively refill, releasing the reservation on
  // failure. This whole lifecycle lives INSIDE the idempotent wrapper so a
  // replayed idempotency key returns the cached link WITHOUT reserving quota a
  // second time. Previously quota was reserved in the tool body before the
  // idempotency check, so every replay leaked a reservation (double-charge).
  const createWithQuota = async (input: CreateInputWithOptional): Promise<Record<string, unknown>> => {
    const { userId } = input;
    let reservedSub: Awaited<ReturnType<typeof loadSubscription>> | null = null;
    if (isBillingEnforce() && userId) {
      let subscription = await loadSubscription(prisma, userId);
      if (!subscription) {
        await prisma.subscription.create({
          data: { userId, plan: "FREE", status: "ACTIVE", anchorDay: Math.min(new Date().getUTCDate(), 28) },
        }).catch(() => {});
        subscription = await loadSubscription(prisma, userId);
      }
      if (subscription) {
        const redis = await getRedis();
        const result = await reserveQuota(prisma, redis, subscription, 1);
        if (!result.allowed) {
          return { error: "Monthly link limit reached. Upgrade or enable auto-refill." };
        }
        reservedSub = subscription;
      }
    }

    let result: Record<string, unknown>;
    try {
      result = await doCreateLnkify(prisma, input.target, input.slug, userId, input.domainId, input.rules);
    } catch (err) {
      if (reservedSub) {
        const redis = await getRedis();
        await releaseQuota(prisma, redis, reservedSub, 1).catch(() => {});
      }
      throw err;
    }

    if (hasError(result)) {
      if (reservedSub) {
        const redis = await getRedis();
        await releaseQuota(prisma, redis, reservedSub, 1).catch(() => {});
      }
      return result;
    }

    const created = result as { id: string; lnkify: string; target: string; userId: string | null };
    if (created.userId) {
      fireEvent(prisma, created.userId, "link.created", {
        id: created.id,
        slug: created.lnkify,
        target: created.target,
      }).catch(() => {});
    }
    if (reservedSub) {
      const redis = await getRedis();
      await proactiveRefill(prisma, redis, reservedSub).catch(() => {});
    }
    return result;
  };

  const createHandler = idempotentHandler(idempotencyAdapter, createWithQuota, idemConfig);

  // Shared bulk implementations, used by BOTH the idempotent handlers and the
  // non-idempotent inline path, so the logic lives in one place. Ownership and
  // slug lookups are batched into single findMany queries instead of a
  // findUnique per item (the GraphQL bulk resolvers do the same), so a 100-item
  // call costs a constant number of round-trips rather than O(N).
  const bulkUpdate = async (userId: string, inputs: UpdateItem[]) => {
    const owned = await prisma.lnkify.findMany({
      where: { id: { in: inputs.map((i) => i.id) }, userId },
      select: { id: true },
    });
    const ownedIds = new Set(owned.map((l) => l.id));
    // Updates are heterogeneous (different fields per row), so each still needs
    // its own updateMany; only the reads are batched.
    const results = await mapWithConcurrency(inputs, BULK_CONCURRENCY, async (item, index) => {
      if (!ownedIds.has(item.id)) return { index, ok: false as const, error: "not found or not owned" };
      try {
        const data: Record<string, string | boolean> = {};
        if (item.target !== undefined) {
          targetUrlSchema.parse(item.target);
          data.target = item.target;
        }
        if (item.title !== undefined) data.title = item.title;
        if (item.enableTracking !== undefined) data.enableTracking = item.enableTracking;
        await prisma.lnkify.updateMany({ where: { id: item.id, userId }, data });
        return { index, ok: true as const, id: item.id };
      } catch (err: unknown) {
        return { index, ok: false as const, error: err instanceof Error ? err.message : "Unknown" };
      }
    });
    // One findMany for every successfully-updated row (payload + cache busting).
    const okIds = results.flatMap((r) => (r.ok ? [r.id] : []));
    const rows = okIds.length
      ? await prisma.lnkify.findMany({ where: { id: { in: okIds } } })
      : [];
    const byId = new Map(rows.map((r) => [r.id, r]));
    for (const row of rows) slugCache.deleteBySlug(row.lnkify);
    return results.map((r) =>
      r.ok ? { index: r.index, ok: true, lnkify: byId.get(r.id) ?? null } : r,
    );
  };

  const bulkDelete = async (userId: string, ids: string[]) => {
    const owned = await prisma.lnkify.findMany({
      where: { id: { in: ids }, userId },
      select: { id: true, lnkify: true },
    });
    const ownedSlug = new Map(owned.map((l) => [l.id, l.lnkify]));
    if (ownedSlug.size > 0) {
      await prisma.lnkify.deleteMany({ where: { id: { in: [...ownedSlug.keys()] }, userId } });
      for (const slug of ownedSlug.values()) slugCache.deleteBySlug(slug);
    }
    return ids.map((id, index) =>
      ownedSlug.has(id) ? { index, id, ok: true } : { index, id, ok: false, error: "not found" },
    );
  };

  const updateHandler = idempotentHandler(
    idempotencyAdapter,
    async (input: UpdateInput) => bulkUpdate(input.userId, input.inputs),
    idemConfig,
  );

  const deleteHandler = idempotentHandler(
    idempotencyAdapter,
    async (input: DeleteInput) => bulkDelete(input.userId, input.ids),
    idemConfig,
  );

  // Generic idempotency wrapper for single-resource create tools. When the
  // client supplies _meta.idempotencyKey, `effect` runs at most once per
  // (user, tool, key), so a retried create returns the cached record instead of
  // duplicating a webhook / bio link / domain / bio page. Without a key it runs
  // directly. The effect returns either { error } (surfaced via toolError) or
  // the created record (surfaced via toolOk), mirroring create_lnkify.
  function idempotentCreate<I>(
    toolName: string,
    effect: (input: I) => Promise<Record<string, unknown>>,
  ): (userId: string | null, extra: McpExtra, input: I) => Promise<Record<string, unknown>> {
    const handler = idempotentHandler(idempotencyAdapter, effect, idemConfig);
    return async (userId, extra, input) => {
      const key = getIdempotencyKey(extra);
      return key ? handler(input, scopedIdemKey(userId, toolName, key)) : effect(input);
    };
  }

  const createWebhookEffect = idempotentCreate(
    "create_webhook",
    async (input: { userId: string; url: string; events: string[] }) => {
      const ent = await entitlementsFor(prisma, input.userId);
      const count = await prisma.webhook.count({ where: { userId: input.userId } });
      if (count >= ent.maxWebhooks) return { error: "Webhook limit reached. Upgrade your plan for more webhooks." };
      const secret = crypto.randomBytes(32).toString("hex");
      const webhook = await prisma.webhook.create({
        data: { userId: input.userId, url: input.url, events: input.events, secret },
      });
      const { secret: _, ...safe } = webhook;
      return safe;
    },
  );

  const createBioPageEffect = idempotentCreate(
    "create_bio_page",
    async (input: { userId: string; slug: string; theme: string | null; title: string | null }) => {
      const ent = await entitlementsFor(prisma, input.userId);
      const bioCount = await prisma.bioPage.count({ where: { userId: input.userId } });
      if (bioCount >= ent.maxBioPages) return { error: `Bio page limit reached (${ent.maxBioPages}). Upgrade to add more.` };
      const bioPage = await prisma.bioPage.create({
        data: { userId: input.userId, slug: input.slug, theme: input.theme, title: input.title },
        include: { links: true },
      });
      return bioPage;
    },
  );

  const addBioLinkEffect = idempotentCreate(
    "add_bio_link",
    async (input: { userId: string; bioPageId: string; label: string | null; url: string; order: number }) => {
      const urlCheck = bioLinkUrlSchema.safeParse(input.url);
      if (!urlCheck.success) return { error: urlCheck.error.errors[0]?.message ?? "Invalid URL" };
      const bioPage = await prisma.bioPage.findUnique({ where: { id: input.bioPageId } });
      if (!bioPage || bioPage.userId !== input.userId) return { error: "Not found" };
      const link = await prisma.bioLink.create({
        data: { bioPageId: input.bioPageId, label: input.label, url: urlCheck.data, order: input.order },
      });
      return link;
    },
  );

  const addDomainEffect = idempotentCreate(
    "add_domain",
    async (input: { userId: string; hostname: string }) => {
      const ent = await entitlementsFor(prisma, input.userId);
      if (ent.customDomains <= 0) return { error: "Custom domains require a paid plan. Upgrade to Starter or Pro." };
      const count = await prisma.domain.count({ where: { userId: input.userId } });
      if (count >= ent.customDomains) return { error: "Custom domain limit reached. Upgrade for more." };
      const { nanoid } = await import("nanoid");
      const txtToken = `lnkify-verify=${nanoid(24)}`;
      const domain = await prisma.domain.create({ data: { userId: input.userId, hostname: input.hostname, txtToken } });
      return domain;
    },
  );

  defineTool(server, "list_lnkifies", "List shortlinks owned by the authenticated user. Supports limit/cursor pagination.", ListLnkifiesShape, async (args, extra) => {
    try {
      const userId = getUserId(extra);
      const lnkifies = await prisma.lnkify.findMany({ where: { userId }, ...pageArgs(args) });
      return toolOk(lnkifies);
    } catch (err: unknown) {
      return safeToolError(err);
    }
  });
  registerToolInfo({ name: "list_lnkifies", description: "List all shortlinks owned by the authenticated user.", inputShape: ListLnkifiesShape });

  defineTool(server, "get_lnkify", "Get a single shortlink by id. Ownership-scoped.", GetLnkifyShape, async (args, extra) => {
    try {
      const userId = getUserId(extra);
      const lnkify = await prisma.lnkify.findUnique({ where: { id: args.id } });
      if (!lnkify || lnkify.userId !== userId) {
        return toolError("Not found");
      }
      return toolOk(lnkify);
    } catch (err: unknown) {
      return safeToolError(err);
    }
  });
  registerToolInfo({ name: "get_lnkify", description: "Get a single shortlink by id.", inputShape: GetLnkifyShape });

  defineTool(server, "create_lnkify", "Create a new shortlink.", CreateLnkifyShape, async (args, extra) => {
    try {
      // getUserId throws UnauthenticatedError when auth is required but absent;
      // keep it inside the try so safeToolError surfaces it as a tool result
      // instead of letting it escape as a raw JSON-RPC protocol error.
      const userId = env.REQUIRE_AUTH_FOR_CREATE
        ? getUserId(extra)
        : getUserIdMaybe(extra);
      const idempotencyKey = getIdempotencyKey(extra);
      const input: CreateInputWithOptional = {
        target: args.target,
        slug: args.slug,
        userId,
        domainId: args.domainId,
        rules: args.rules,
      };
      // Quota is reserved inside createWithQuota, which runs at most once per
      // idempotency key — so a replay never double-charges.
      const result = idempotencyKey
        ? await createHandler(input, scopedIdemKey(userId, "create_lnkify", idempotencyKey))
        : await createWithQuota(input);
      if (hasError(result)) return toolError(result.error);
      return toolOk(result);
    } catch (err: unknown) {
      return safeToolError(err);
    }
  });
  registerToolInfo({ name: "create_lnkify", description: "Create a new shortlink.", inputShape: CreateLnkifyShape });

  defineTool(server, "update_lnkifies", "Bulk update shortlinks. Ownership-scoped.", UpdateLnkifiesShape, async (args, extra) => {
    try {
      const userId = getUserId(extra);
      const idempotencyKey = getIdempotencyKey(extra);
      const inputs: UpdateItem[] = args.inputs;

      if (inputs.length > 1) {
        const ent = await entitlementsFor(prisma, userId);
        if (!ent.canBulk) return toolError("Bulk operations require a paid plan (Starter or Pro).");
      }

      const results = idempotencyKey
        ? await updateHandler({ userId, inputs }, scopedIdemKey(userId, "update_lnkifies", idempotencyKey))
        : await bulkUpdate(userId, inputs);
      return toolOk(results);
    } catch (err: unknown) {
      return safeToolError(err);
    }
  });
  registerToolInfo({ name: "update_lnkifies", description: "Bulk update shortlinks.", inputShape: UpdateLnkifiesShape });

  defineTool(server, "delete_lnkifies", "Bulk delete shortlinks. Ownership-scoped.", DeleteLnkifiesShape, async (args, extra) => {
    try {
      const userId = getUserId(extra);
      const idempotencyKey = getIdempotencyKey(extra);
      const ids: string[] = args.ids;

      if (ids.length > 1) {
        const ent = await entitlementsFor(prisma, userId);
        if (!ent.canBulk) return toolError("Bulk operations require a paid plan (Starter or Pro).");
      }

      const results = idempotencyKey
        ? await deleteHandler({ userId, ids }, scopedIdemKey(userId, "delete_lnkifies", idempotencyKey))
        : await bulkDelete(userId, ids);
      return toolOk(results);
    } catch (err: unknown) {
      return safeToolError(err);
    }
  });
  registerToolInfo({ name: "delete_lnkifies", description: "Bulk delete shortlinks.", inputShape: DeleteLnkifiesShape });

  defineTool(server, "get_hit_stats", "Get click analytics for a shortlink. Ownership-scoped.", GetHitStatsShape, async (args, extra) => {
    try {
      const userId = getUserId(extra);
      const lnkify = await prisma.lnkify.findUnique({ where: { id: args.id } });
      if (!lnkify || lnkify.userId !== userId) {
        return toolError("Not found");
      }
      // Cap the raw hit rows returned (most recent first) so a high-traffic link
      // can't pull an unbounded result set into memory. Aggregates below still
      // reflect all hits via groupBy.
      const hits = await prisma.hits.findMany({
        where: { lnkifyId: args.id },
        orderBy: { createdAt: "desc" },
        take: Math.min(args.limit ?? 1000, 1000),
      });
      const byCountry = await prisma.hits.groupBy({
        by: ["locationCountryCode", "locationCountryName"],
        _count: { id: true },
        where: { lnkifyId: args.id },
      });
      const byCountryResult = byCountry.map((item) => {
        const count = typeof item._count === "object" && item._count !== null && "id" in item._count ? (item._count as Record<string, unknown>).id : 0;
        return {
          country: { code: item.locationCountryCode, name: item.locationCountryName },
          count: typeof count === "number" ? count : 0,
        };
      });
      const safeHits = hits.map(({ ip: _ip, ...rest }) => rest);
      return toolOk({
        hitCount: lnkify.hitCount,
        hits: safeHits,
        byCountry: byCountryResult,
      });
    } catch (err: unknown) {
      return safeToolError(err);
    }
  });
  registerToolInfo({ name: "get_hit_stats", description: "Get click analytics for a shortlink.", inputShape: GetHitStatsShape });

  defineTool(server, "add_domain", "Add a custom domain for shortlinks. Requires paid plan.", AddDomainShape, async (args, extra) => {
    try {
      const userId = getUserId(extra);
      const hostname = args.hostname.toLowerCase().trim();
      const result = await addDomainEffect(userId, extra, { userId, hostname });
      if (hasError(result)) return toolError(result.error);
      return toolOk(result);
    } catch (err: unknown) {
      return safeToolError(err);
    }
  });
  registerToolInfo({ name: "add_domain", description: "Add a custom domain for shortlinks.", inputShape: AddDomainShape });

  defineTool(server, "verify_domain", "Verify a custom domain by checking DNS TXT record.", VerifyDomainShape, async (args, extra) => {
    try {
      const userId = getUserId(extra);

      const ent = await entitlementsFor(prisma, userId);
      if (ent.customDomains <= 0) {
        return toolError("Custom domains require a paid plan. Upgrade to Starter or Pro.");
      }
      const domain = await prisma.domain.findUnique({ where: { id: args.id } });
      if (!domain || domain.userId !== userId) return toolError("Not found or not authorized");
      if (domain.verified) return toolOk({ verified: true, message: "Already verified" });

      const { promises: dns } = await import("dns");
      const records = await dns.resolveTxt(`_lnkify-verify.${domain.hostname}`);
      const found = records.some(r => r.join("") === domain.txtToken);
      if (found) {
        await prisma.domain.update({ where: { id: domain.id }, data: { verified: true, verifiedAt: new Date(), sslStatus: "active" } });
        return toolOk({ verified: true });
      }
      return toolError(`TXT record not found. Add TXT _lnkify-verify.${domain.hostname} = ${domain.txtToken}`);
    } catch (err: unknown) {
      return safeToolError(err);
    }
  });
  registerToolInfo({ name: "verify_domain", description: "Verify a custom domain by DNS TXT record.", inputShape: VerifyDomainShape });

  defineTool(server, "list_domains", "List custom domains for the authenticated user. Supports limit/cursor pagination.", ListDomainsShape, async (args, extra) => {
    try {
      const userId = getUserId(extra);
      const domains = await prisma.domain.findMany({ where: { userId }, ...pageArgs(args) });
      return toolOk(domains);
    } catch (err: unknown) {
      return safeToolError(err);
    }
  });
  registerToolInfo({ name: "list_domains", description: "List all custom domains.", inputShape: ListDomainsShape });

  defineTool(server, "delete_domain", "Delete a custom domain.", DeleteDomainShape, async (args, extra) => {
    try {
      const userId = getUserId(extra);
      const domain = await prisma.domain.findUnique({ where: { id: args.id } });
      if (!domain || domain.userId !== userId) return toolError("Not found or not authorized");
      await prisma.domain.delete({ where: { id: args.id } });
      return toolOk({ deleted: true });
    } catch (err: unknown) {
      return safeToolError(err);
    }
  });
  registerToolInfo({ name: "delete_domain", description: "Delete a custom domain.", inputShape: DeleteDomainShape });

  defineTool(server, "get_qr_code", "Generate a QR code for a shortlink. Returns the QR code as SVG (default), PNG, or data URL.", GetQRCodeShape, async (args, extra) => {
    try {
      const userId = getUserId(extra);
      const slugCheck = customSlugSchema.safeParse(args.slug);
      if (!slugCheck.success) return toolError("Invalid slug format");
      const lnkify = await prisma.lnkify.findFirst({
        where: { lnkify: args.slug, ...(args.domainId ? { domainId: args.domainId } : { domainId: null }) },
        include: { domain: true },
      });
      // Ownership-scoped: only the link's owner can generate its QR code, and we
      // don't leak existence of other users' slugs.
      if (!lnkify || lnkify.userId !== userId) return toolError("Shortlink not found");

      // Build the URL from the link's actual origin: its verified custom domain
      // if set, otherwise the configured public apex.
      const origin = lnkify.domain?.hostname
        ? `https://${lnkify.domain.hostname}`
        : env.PUBLIC_BASE_URL;
      const shortUrl = `${origin}/${args.slug}?qr=1`;
      const format = args.format || "svg";
      const size = args.size || 256;
      const ecc = args.ecc || "M";

      const qr = await generateQRCode(shortUrl, format, size, ecc);
      return toolOk({ url: shortUrl, qrCode: qr, format, size });
    } catch (err: unknown) {
      return safeToolError(err);
    }
  });
  registerToolInfo({ name: "get_qr_code", description: "Generate a QR code for a shortlink.", inputShape: GetQRCodeShape });

  defineTool(server, "create_webhook", "Create a webhook endpoint for link events.", CreateWebhookShape, async (args, extra) => {
    try {
      const userId = getUserId(extra);
      validateWebhookUrl(args.url);
      const result = await createWebhookEffect(userId, extra, { userId, url: args.url, events: args.events });
      if (hasError(result)) return toolError(result.error);
      return toolOk(result);
    } catch (err: unknown) {
      return safeToolError(err);
    }
  });
  registerToolInfo({ name: "create_webhook", description: "Create a webhook endpoint.", inputShape: CreateWebhookShape });

  defineTool(server, "list_webhooks", "List webhook endpoints. Supports limit/cursor pagination.", ListWebhooksShape, async (args, extra) => {
    try {
      const userId = getUserId(extra);
      const webhooks = await prisma.webhook.findMany({ where: { userId }, ...pageArgs(args) });
      return toolOk(webhooks.map(({ secret: _, ...rest }) => rest));
    } catch (err: unknown) {
      return safeToolError(err);
    }
  });
  registerToolInfo({ name: "list_webhooks", description: "List all webhook endpoints.", inputShape: ListWebhooksShape });

  defineTool(server, "delete_webhook", "Delete a webhook endpoint.", DeleteWebhookShape, async (args, extra) => {
    try {
      const userId = getUserId(extra);
      const webhook = await prisma.webhook.findUnique({ where: { id: args.id } });
      if (!webhook || webhook.userId !== userId) return toolError("Not found");
      await prisma.webhook.delete({ where: { id: args.id } });
      return toolOk({ deleted: true });
    } catch (err: unknown) {
      return safeToolError(err);
    }
  });
  registerToolInfo({ name: "delete_webhook", description: "Delete a webhook endpoint.", inputShape: DeleteWebhookShape });

  defineTool(server, "create_bio_page", "Create a link-in-bio page.", CreateBioPageShape, async (args, extra) => {
    try {
      const userId = getUserId(extra);
      const slugCheck = bioPageSlugSchema.safeParse(args.slug);
      if (!slugCheck.success) return toolError(slugCheck.error.errors[0]!.message);
      const slug = slugCheck.data;
      const result = await createBioPageEffect(userId, extra, {
        userId, slug, theme: args.theme ?? null, title: args.title ?? null,
      });
      if (hasError(result)) return toolError(result.error);
      return toolOk(result);
    } catch (err: unknown) {
      return safeToolError(err);
    }
  });
  registerToolInfo({ name: "create_bio_page", description: "Create a link-in-bio page.", inputShape: CreateBioPageShape });

  defineTool(server, "add_bio_link", "Add a link to a bio page.", AddBioLinkShape, async (args, extra) => {
    try {
      const userId = getUserId(extra);
      const result = await addBioLinkEffect(userId, extra, {
        userId, bioPageId: args.bioPageId, label: args.label ?? null, url: args.url, order: args.order ?? 0,
      });
      if (hasError(result)) return toolError(result.error);
      return toolOk(result);
    } catch (err: unknown) {
      return safeToolError(err);
    }
  });
  registerToolInfo({ name: "add_bio_link", description: "Add a link to a bio page.", inputShape: AddBioLinkShape });

  defineTool(server, "list_bio_pages", "List bio pages for the authenticated user. Supports limit/cursor pagination.", ListBioPagesShape, async (args, extra) => {
    try {
      const userId = getUserId(extra);
      const pages = await prisma.bioPage.findMany({
        where: { userId },
        include: { links: { orderBy: { order: "asc" } } },
        ...pageArgs(args),
      });
      return toolOk(pages);
    } catch (err: unknown) {
      return safeToolError(err);
    }
  });
  registerToolInfo({ name: "list_bio_pages", description: "List all bio pages.", inputShape: ListBioPagesShape });

  defineTool(server, "get_subscription", "Get the authenticated user's subscription status and plan info.", GetSubscriptionInput.shape, async (_args, extra) => {
    try {
      const userId = getUserId(extra);
      const sub = await loadSubscription(prisma, userId);
      if (!sub) return toolOk({ plan: "FREE", status: "ACTIVE", effectivePlan: "FREE", currentPeriodEnd: null });
      const plan = effectivePlan(sub);
      const ent = getEntitlements(sub);
      return toolOk({
        plan: sub.plan,
        status: sub.status,
        effectivePlan: plan,
        currentPeriodEnd: sub.currentPeriodEnd,
        autoRefillEnabled: sub.autoRefill?.enabled ?? false,
        entitlements: {
          monthlyLinkQuota: ent.monthlyLinkQuota,
          customDomains: ent.customDomains,
          maxWebhooks: ent.maxWebhooks,
          maxBioPages: ent.maxBioPages,
          mcpAccess: ent.mcpAccess,
          canBulk: ent.canBulk,
        },
      });
    } catch (err: unknown) {
      return safeToolError(err);
    }
  });
  registerToolInfo({ name: "get_subscription", description: "Get the authenticated user's subscription status and plan info.", inputShape: GetSubscriptionInput.shape });

  defineTool(server, "get_usage", "Get the authenticated user's current usage meter: links created vs allowance.", GetUsageInput.shape, async (_args, extra) => {
    try {
      const userId = getUserId(extra);
      const sub = await loadSubscription(prisma, userId);
      if (!sub) return toolOk({ linksCreated: 0, allowance: 0, periodStart: null, periodEnd: null });
      const ent = getEntitlements(sub);
      const meter = sub.usageMeters[0];
      let linksCreated = meter?.linksCreated ?? 0;
      const refillLinks = meter?.refillLinks ?? 0;
      if (meter) {
        const redis = await getRedis();
        if (redis) {
          const usageKey = `usage:${sub.id}:${meter.periodStart.toISOString().slice(0, 10)}`;
          const redisVal = await redis.get(usageKey);
          if (redisVal !== null) {
            const parsed = parseInt(redisVal, 10) || 0;
            linksCreated = Math.max(linksCreated, parsed);
          }
        }
      }
      const allowance = ent.monthlyLinkQuota + refillLinks;
      return toolOk({
        linksCreated,
        allowance,
        refillLinks,
        refillCount: meter?.refillCount ?? 0,
        periodStart: meter?.periodStart ?? null,
        periodEnd: meter?.periodEnd ?? null,
      });
    } catch (err: unknown) {
      return safeToolError(err);
    }
  });
  registerToolInfo({ name: "get_usage", description: "Get the authenticated user's current usage meter.", inputShape: GetUsageInput.shape });
}

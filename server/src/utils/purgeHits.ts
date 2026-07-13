import { PrismaClient, Plan, Prisma } from "@prisma/client";
import { env } from "./env";
import { PLAN_FEATURES } from "../billing/entitlements";

function retentionDays(planRetention: number): number {
  const cap = env.IP_RETENTION_DAYS;
  return cap ? Math.min(planRetention, cap) : planRetention;
}

function cutoffDays(days: number): Date {
  return new Date(Date.now() - days * 86400000);
}

// Delete matching hits in bounded batches rather than one giant statement, so a
// large purge doesn't lock the table or hold a long transaction. Pauses briefly
// between batches to let other traffic through.
const PURGE_BATCH = 5000;

async function purgeBatched(prisma: PrismaClient, where: Prisma.HitsWhereInput): Promise<number> {
  let total = 0;
  for (;;) {
    const rows = await prisma.hits.findMany({ where, select: { id: true }, take: PURGE_BATCH });
    if (rows.length === 0) break;
    const res = await prisma.hits.deleteMany({ where: { id: { in: rows.map((r) => r.id) } } });
    total += res.count;
    if (rows.length < PURGE_BATCH) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return total;
}

export async function purgeOldHits(prisma: PrismaClient): Promise<number> {
  const freeCutoff = cutoffDays(retentionDays(PLAN_FEATURES.FREE.analyticsRetentionDays));
  const starterCutoff = cutoffDays(retentionDays(PLAN_FEATURES.STARTER.analyticsRetentionDays));
  const proCutoff = cutoffDays(retentionDays(PLAN_FEATURES.PRO.analyticsRetentionDays));

  let totalDeleted = 0;

  // Fast path: purge all hits older than the shortest retention window
  // (freeCutoff) without any joins. This eliminates the majority of stale
  // rows regardless of plan.
  totalDeleted += await purgeBatched(prisma, {
    createdAt: { lt: freeCutoff },
  });

  // Remaining hits are >= freeCutoff. Use plan-scoped joins only for the
  // plans with longer retention windows. FREE plan users have no hits older
  // than freeCutoff at this point, so the FREE join is skipped entirely.
  for (const { plan, cutoff } of [
    { plan: "STARTER" as Plan, cutoff: starterCutoff },
    { plan: "PRO" as Plan, cutoff: proCutoff },
  ]) {
    totalDeleted += await purgeBatched(prisma, {
      createdAt: { lt: cutoff },
      lnkify: { user: { subscription: { plan } } },
    });
  }

  return totalDeleted;
}

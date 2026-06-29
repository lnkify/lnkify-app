import { useCallback } from "react";
import { useQuery } from "@apollo/client";
import { ME_SUB, ME_USAGE } from "../graphql/operations";
import type { Plan } from "../app/dashboard/types";

/* The server's Plan enum is UPPERCASE; the dashboard uses lowercase. */
export function planFromServer(p?: string | null): Plan {
  switch (p) {
    case "PRO": return "pro";
    case "STARTER": return "starter";
    default: return "free";
  }
}

export interface SubscriptionInfo {
  plan: Plan;
  status: string | null;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: string | null;
  used: number;
  allowance: number;
  loading: boolean;
}

interface MeSub { meSub: { id: string; plan: string; status: string; currentPeriodEnd: string | null; cancelAtPeriodEnd: boolean } | null }
interface MeUsage { meUsage: { allowance: number; linksCreated: number; refillLinks: number } | null }

export function useSubscription(): SubscriptionInfo & { refetch: () => void } {
  const { data: subData, loading: subLoading, refetch: refetchSub } = useQuery<MeSub>(ME_SUB, { fetchPolicy: "cache-and-network" });
  const { data: usageData, loading: usageLoading, refetch: refetchUsage } = useQuery<MeUsage>(ME_USAGE, { fetchPolicy: "cache-and-network" });
  const refetch = useCallback(() => { refetchSub(); refetchUsage(); }, [refetchSub, refetchUsage]);
  return {
    plan: planFromServer(subData?.meSub?.plan),
    status: subData?.meSub?.status ?? null,
    cancelAtPeriodEnd: subData?.meSub?.cancelAtPeriodEnd ?? false,
    currentPeriodEnd: subData?.meSub?.currentPeriodEnd ?? null,
    used: usageData?.meUsage?.linksCreated ?? 0,
    allowance: usageData?.meUsage?.allowance ?? 0,
    loading: subLoading || usageLoading,
    refetch,
  };
}

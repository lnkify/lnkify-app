import { IpregistryClient } from "@ipregistry/client";
import { env } from "./env";
import { logger } from "./logger";

const client = new IpregistryClient(env.IPREGISTRY_API_KEY ?? "");

interface IspResult {
  type: string | null | undefined;
  isp: string | null | undefined;
  timezone: {
    name: string | null | undefined;
    offset: number | null | undefined;
    id: string | null | undefined;
    abbreviation: string | null | undefined;
  };
  location: {
    name: string | null | undefined;
    city: string | null | undefined;
    postal: string | null | undefined;
    country: {
      name: string | null | undefined;
      code: string | null | undefined;
    };
    continent: {
      code: string | null | undefined;
      name: string | null | undefined;
    };
  };
}

let activeLookups = 0;
const MAX_CONCURRENT_LOOKUPS = 10;

async function lookupWithTimeout(ip: string, timeoutMs = 5000): Promise<IspResult | null> {
  try {
    const result = await Promise.race([
      client.lookup(ip),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("ipregistry timeout")), timeoutMs)
      ),
    ]);
    const { data } = result;

    return {
      type: data?.company?.type ?? null,
      isp: data?.connection?.organization ?? null,
      timezone: {
        name: data?.time_zone?.name ?? null,
        offset: data?.time_zone?.offset ?? null,
        id: data?.time_zone?.id ?? null,
        abbreviation: data?.time_zone?.abbreviation ?? null,
      },
      location: {
        name: data?.location?.region?.name ?? null,
        city: data?.location?.city ?? null,
        postal: data?.location?.postal ?? null,
        country: {
          name: data?.location?.country?.name ?? null,
          code: data?.location?.country?.code ?? null,
        },
        continent: {
          code: data?.location?.continent?.code ?? null,
          name: data?.location?.continent?.name ?? null,
        },
      },
    };
  } catch (err) {
    logger.warn({ err }, "ipregistry lookup failed");
    return null;
  }
}

async function lookupWithLimit(ip: string): Promise<IspResult | null> {
  if (activeLookups >= MAX_CONCURRENT_LOOKUPS) {
    logger.warn("ipregistry lookup dropped (concurrency cap)");
    return null;
  }
  activeLookups++;
  try {
    return await lookupWithTimeout(ip);
  } finally {
    activeLookups--;
  }
}

const isp = async (ip: string): Promise<IspResult | Record<string, never>> => {
  const result = await lookupWithLimit(ip);
  if (!result) return {};
  return result;
};

export default isp;

import isp from "./isp";
import parser from "ua-parser-js";
import type { PrismaClient } from "@prisma/client";
import { logger } from "./logger";
import { anonymizeIp } from "./ipAnonymizer";
import { env } from "./env";

interface HitInsertArgs {
  ip: string;
  userAgent: string;
  lnkifyId?: string;
  prisma: PrismaClient;
  channel?: string;
  matchedRuleId?: string;
  bioLinkId?: string;
}

interface IspFields {
  ip: string;
  type: string | null | undefined;
  isp: string | null | undefined;
  timezoneName: string | null | undefined;
  timezoneOffset: number | null | undefined;
  timezoneId: string | null | undefined;
  timezoneAbbreviation: string | null | undefined;
  locationName: string | null | undefined;
  locationCity: string | null | undefined;
  locationPostal: string | null | undefined;
  locationCountryName: string | null | undefined;
  locationCountryCode: string | null | undefined;
  locationContinentName: string | null | undefined;
  locationContinentCode: string | null | undefined;
}

const extractIspInfo = (raw: Record<string, unknown>, ip: string): IspFields | null => {
  const tz = raw.timezone as Record<string, unknown> | undefined;
  const loc = raw.location as Record<string, unknown> | undefined;
  const country = loc?.country as Record<string, unknown> | undefined;
  const continent = loc?.continent as Record<string, unknown> | undefined;
  return {
    ip,
    type: raw.type as string | null | undefined,
    isp: raw.isp as string | null | undefined,
    timezoneName: tz?.name as string | null | undefined,
    timezoneOffset: tz?.offset as number | null | undefined,
    timezoneId: tz?.id as string | null | undefined,
    timezoneAbbreviation: tz?.abbreviation as string | null | undefined,
    locationName: loc?.name as string | null | undefined,
    locationCity: loc?.city as string | null | undefined,
    locationPostal: loc?.postal as string | null | undefined,
    locationCountryName: country?.name as string | null | undefined,
    locationCountryCode: country?.code as string | null | undefined,
    locationContinentName: continent?.name as string | null | undefined,
    locationContinentCode: continent?.code as string | null | undefined,
  };
};

// Hits are only persisted when lnkifyId is provided (short-link redirects).
// Bio page views are intentionally excluded from the Hits table — they are
// tracked via the bio.viewed webhook instead (see server/src/routes/bio.ts).
// The bioLinkId parameter is accepted for future use if lnkifyId is made
// optional in the schema, allowing bio-only hits to be recorded.
const handleHitInsert = async ({ ip, userAgent, lnkifyId, prisma, channel, matchedRuleId, bioLinkId }: HitInsertArgs): Promise<void> => {
  try {
    const truncatedUserAgent = userAgent.slice(0, 1024);
    const parsedUserAgent = parser(truncatedUserAgent);
    const {
      browser: { name: browserName, version: browserVersion },
      os: { name: OSName, version: OSVersion },
    } = parsedUserAgent;

    const ipToLookup = ip;
    let ipInfo: IspFields | null = null;
    try {
      if (ipToLookup) {
        const rawIspInfo = await isp(ipToLookup);
        if (rawIspInfo && typeof rawIspInfo === "object" && !Array.isArray(rawIspInfo)) {
          ipInfo = extractIspInfo(rawIspInfo as Record<string, unknown>, ipToLookup);
        }
      }
    } catch (error) {
      logger.error({ err: error }, "ip lookup error during hit insert");
    }

    const storedIp = env.IP_ANONYMIZE ? anonymizeIp(ipInfo?.ip ?? ipToLookup) : (ipInfo?.ip ?? ipToLookup);

    if (lnkifyId) {
      await prisma.$transaction([
        prisma.hits.create({
          data: {
            lnkifyId,
            ip: storedIp,
            type: ipInfo?.type ?? null,
            isp: ipInfo?.isp ?? null,
            timezoneName: ipInfo?.timezoneName ?? null,
            timezoneOffset: ipInfo?.timezoneOffset ?? null,
            timezoneId: ipInfo?.timezoneId ?? null,
            timezoneAbbreviation: ipInfo?.timezoneAbbreviation ?? null,
            locationName: ipInfo?.locationName ?? null,
            locationCity: ipInfo?.locationCity ?? null,
            locationPostal: ipInfo?.locationPostal ?? null,
            locationCountryName: ipInfo?.locationCountryName ?? null,
            locationCountryCode: ipInfo?.locationCountryCode ?? null,
            locationContinentName: ipInfo?.locationContinentName ?? null,
            locationContinentCode: ipInfo?.locationContinentCode ?? null,
            browserName: browserName ?? null,
            browserVersion: browserVersion ?? null,
            OSName: OSName ?? null,
            OSVersion: OSVersion ?? null,
            channel: channel ?? "click",
            matchedRuleId: matchedRuleId ?? null,
            bioLinkId: bioLinkId ?? null,
          },
        }),
        prisma.lnkify.update({
          where: { id: lnkifyId },
          data: { hitCount: { increment: 1 } },
        }),
      ]);
    }
  } catch (err) {
    logger.error({ err }, "ip address resolving error during hit insert");
  }
};

export default handleHitInsert;

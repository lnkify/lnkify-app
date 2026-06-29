import { customAlphabet } from "nanoid";
import type { PrismaClient } from "@prisma/client";

// The alphabet intentionally excludes "@" — nanoid's default URL-safe
// characters are A-Za-z0-9_-.  "@" is not URL-safe in path segments.
export const generateId = (size = 7): string => {
  return customAlphabet("0123456789abcdefghijklmnopqrstuvwxyz", size)();
};

// Uniqueness is per (lnkify, domainId) — matching the DB `@@unique([lnkify,
// domainId])`. A slug must be scoped to the same domain (null = apex) it is
// being created under, otherwise custom slugs are wrongly rejected across
// domains and the apex random namespace is exhausted globally.
export const isDuplicateLnkify = async (
  prisma: PrismaClient,
  lnkify: string,
  domainId: string | null = null,
): Promise<boolean> => {
  const column = await prisma.lnkify.count({
    where: { lnkify, domainId },
  });
  return column > 0;
};

export const createRandomLnkify = async (
  prisma: PrismaClient,
  size = 7,
  domainId: string | null = null,
): Promise<string> => {
  let lnkify = generateId(size);
  while (await isDuplicateLnkify(prisma, lnkify, domainId)) {
    lnkify = generateId(size);
  }
  return lnkify;
};

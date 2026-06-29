/**
 * Seed a fully-populated test account with ~2 weeks of realistic data.
 *
 * Creates (idempotently — wipes and recreates the same email each run):
 *   - a user you can log in as
 *   - a PRO subscription + usage meter + auto-refill setting
 *   - a real API key (printed once)
 *   - a verified custom domain + an unverified one
 *   - a spread of short links (some with smart-routing rules, one on the
 *     custom domain), created across the last 14 days
 *   - thousands of click Hits spread over 14 days with realistic geo /
 *     device / browser / channel distributions
 *   - a webhook with a fortnight of deliveries
 *   - a link-in-bio page with links
 *
 * Usage:
 *   pnpm seed:test
 *   TEST_EMAIL=me@example.com TEST_PASSWORD=Secret123! pnpm seed:test
 *
 * Requires DATABASE_URL and APIKEY_PEPPER in the environment (same as the app).
 */
import { PrismaClient, type Plan, type SubscriptionStatus } from "@prisma/client";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { generateApiKey } from "../src/utils/apiKey";
import { computePeriodAnchor } from "../src/billing/quota";

const prisma = new PrismaClient();

const EMAIL = process.env.TEST_EMAIL ?? "test@lnkify.io";
const PASSWORD = process.env.TEST_PASSWORD ?? "Test1234!";
const NAME = process.env.TEST_NAME ?? "Test Account";
const DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = Date.now();

/* ─── Deterministic RNG (reproducible runs) ──────────────────────────── */
let seed = 0x9e3779b9;
function rng(): number {
  // mulberry32
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const randInt = (min: number, max: number) => Math.floor(rng() * (max - min + 1)) + min;
function pick<T>(weighted: [T, number][]): T {
  const total = weighted.reduce((s, [, w]) => s + w, 0);
  let r = rng() * total;
  for (const [v, w] of weighted) { if ((r -= w) <= 0) return v; }
  return weighted[weighted.length - 1]![0];
}

/* ─── Realistic dimension tables ─────────────────────────────────────── */
const COUNTRIES: [{ code: string; name: string; continent: [string, string]; city: string }, number][] = [
  [{ code: "US", name: "United States", continent: ["North America", "NA"], city: "New York" }, 34],
  [{ code: "GB", name: "United Kingdom", continent: ["Europe", "EU"], city: "London" }, 14],
  [{ code: "DE", name: "Germany", continent: ["Europe", "EU"], city: "Berlin" }, 10],
  [{ code: "CA", name: "Canada", continent: ["North America", "NA"], city: "Toronto" }, 8],
  [{ code: "FR", name: "France", continent: ["Europe", "EU"], city: "Paris" }, 7],
  [{ code: "IN", name: "India", continent: ["Asia", "AS"], city: "Bengaluru" }, 7],
  [{ code: "AU", name: "Australia", continent: ["Oceania", "OC"], city: "Sydney" }, 5],
  [{ code: "BR", name: "Brazil", continent: ["South America", "SA"], city: "São Paulo" }, 5],
  [{ code: "NL", name: "Netherlands", continent: ["Europe", "EU"], city: "Amsterdam" }, 4],
  [{ code: "JP", name: "Japan", continent: ["Asia", "AS"], city: "Tokyo" }, 4],
  [{ code: "SG", name: "Singapore", continent: ["Asia", "AS"], city: "Singapore" }, 2],
];
const DEVICES: [{ type: "desktop" | "mobile" | "tablet"; os: [string, string][]; browser: [string, string][] }, number][] = [
  [{ type: "desktop", os: [["Windows", "10"], ["macOS", "14.4"], ["Linux", "x86_64"]], browser: [["Chrome", "124.0"], ["Edge", "124.0"], ["Firefox", "125.0"], ["Safari", "17.4"]] }, 52],
  [{ type: "mobile", os: [["iOS", "17.4"], ["Android", "14"]], browser: [["Safari", "17.4"], ["Chrome", "124.0"]] }, 41],
  [{ type: "tablet", os: [["iPadOS", "17.4"], ["Android", "14"]], browser: [["Safari", "17.4"], ["Chrome", "124.0"]] }, 7],
];
const CHANNELS: [string, number][] = [["click", 82], ["qr", 18]];

function randomIp(): string {
  return `${randInt(11, 223)}.${randInt(0, 255)}.${randInt(0, 255)}.${randInt(1, 254)}`;
}

// A timestamp within the last DAYS, biased toward business hours (UTC).
function randomHitTime(linkCreatedMs: number): number {
  const earliest = Math.max(linkCreatedMs, NOW - DAYS * DAY_MS);
  const base = earliest + rng() * (NOW - earliest);
  const d = new Date(base);
  // Nudge the hour toward 8–22 to look like real traffic.
  d.setUTCHours(randInt(7, 22), randInt(0, 59), randInt(0, 59), 0);
  return Math.min(d.getTime(), NOW);
}

/* ─── Link blueprint ─────────────────────────────────────────────────── */
interface LinkSpec {
  lnkify: string;
  target: string;
  title: string;
  ageDays: number;          // created this many days ago
  baseHits: number;         // approx clicks to generate
  tracking?: boolean;
  onCustomDomain?: boolean;
  rules?: { type: "country" | "device" | "time"; value: string; target: string }[];
}

const LINKS: LinkSpec[] = [
  { lnkify: "launch24", title: "Product launch announcement", target: "https://example.com/blog/launching-v2-the-big-one", ageDays: 14, baseHits: 540,
    rules: [
      { type: "country", value: "GB", target: "https://example.co.uk/blog/launching-v2" },
      { type: "device", value: "mobile", target: "https://example.com/m/launch" },
    ] },
  { lnkify: "pricing", title: "Pricing page", target: "https://example.com/pricing", ageDays: 13, baseHits: 410 },
  { lnkify: "docs", title: "Developer docs", target: "https://docs.example.com/getting-started", ageDays: 12, baseHits: 300 },
  { lnkify: "webinar", title: "Q3 webinar registration", target: "https://example.com/events/q3-webinar", ageDays: 10, baseHits: 220,
    rules: [{ type: "time", value: "09-17", target: "https://example.com/events/q3-webinar?utm=workhours" }] },
  { lnkify: "ios-app", title: "iOS app store", target: "https://apps.apple.com/app/example/id000000000", ageDays: 9, baseHits: 180,
    rules: [{ type: "device", value: "desktop", target: "https://example.com/download" }] },
  { lnkify: "newsletter", title: "Newsletter signup", target: "https://example.com/newsletter", ageDays: 8, baseHits: 150 },
  { lnkify: "promo-spring", title: "Spring promo (custom domain)", target: "https://example.com/spring-sale", ageDays: 7, baseHits: 260, onCustomDomain: true },
  { lnkify: "careers", title: "We're hiring", target: "https://example.com/careers", ageDays: 6, baseHits: 95 },
  { lnkify: "case-study", title: "Acme case study", target: "https://example.com/customers/acme", ageDays: 4, baseHits: 70 },
  { lnkify: "demo", title: "Book a demo", target: "https://example.com/demo", ageDays: 3, baseHits: 130 },
  { lnkify: "changelog", title: "Changelog", target: "https://example.com/changelog", ageDays: 2, baseHits: 40, tracking: false },
  { lnkify: "gh", title: "GitHub repo", target: "https://github.com/example/example", ageDays: 1, baseHits: 22 },
];

async function wipeExisting(): Promise<void> {
  const existing = await prisma.user.findUnique({ where: { email: EMAIL } });
  if (!existing) return;
  // Lnkify has no cascade from User; delete links first (Hits cascade), then
  // the user (Subscription / ApiKey / Domain / Webhook / BioPage cascade).
  await prisma.lnkify.deleteMany({ where: { userId: existing.id } });
  await prisma.user.delete({ where: { id: existing.id } });
  console.log(`• wiped existing account ${EMAIL}`);
}

async function main(): Promise<void> {
  console.log(`Seeding test account → ${EMAIL}`);
  await wipeExisting();

  /* User */
  const password = await bcrypt.hash(PASSWORD, 12);
  const user = await prisma.user.create({
    data: { name: NAME, email: EMAIL, password, createdAt: new Date(NOW - 30 * DAY_MS) },
  });

  /* Subscription (PRO / ACTIVE) + usage meter + auto-refill */
  const anchorDay = 1;
  const { start, end } = computePeriodAnchor(anchorDay);
  const sub = await prisma.subscription.create({
    data: {
      userId: user.id,
      plan: "PRO" as Plan,
      status: "ACTIVE" as SubscriptionStatus,
      currentPeriodStart: start,
      currentPeriodEnd: end,
      anchorDay,
      stripeCustomerId: `cus_test_${user.id.slice(0, 12)}`,
    },
  });
  await prisma.autoRefillSetting.create({
    data: { subscriptionId: sub.id, enabled: true, thresholdPercent: 20, refillPackLinks: 1250, maxMonthlySpend: 5000 },
  });
  await prisma.usageMeter.create({
    data: { subscriptionId: sub.id, periodStart: start, periodEnd: end, linksCreated: LINKS.length },
  });

  /* API key (printed once below) */
  const key = generateApiKey();
  await prisma.apiKey.create({
    data: {
      userId: user.id,
      label: "Seed test key",
      hashedKey: key.hashedKey,
      prefix: key.prefix,
      last4: key.last4,
      createdAt: new Date(NOW - 20 * DAY_MS),
      lastUsedAt: new Date(NOW - 2 * 60 * 60 * 1000),
    },
  });

  /* Domains: one verified (used by a link), one pending */
  const verifiedDomain = await prisma.domain.create({
    data: {
      userId: user.id,
      hostname: "links.testbrand.io",
      verified: true,
      verifiedAt: new Date(NOW - 18 * DAY_MS),
      sslStatus: "active",
      txtToken: `lnkify-verify=${crypto.randomBytes(16).toString("hex")}`,
      createdAt: new Date(NOW - 19 * DAY_MS),
    },
  });
  await prisma.domain.create({
    data: {
      userId: user.id,
      hostname: "go.testbrand.io",
      verified: false,
      sslStatus: "pending",
      txtToken: `lnkify-verify=${crypto.randomBytes(16).toString("hex")}`,
      createdAt: new Date(NOW - 2 * DAY_MS),
    },
  });

  /* Links + Hits */
  let totalHits = 0;
  for (const spec of LINKS) {
    const createdAt = new Date(NOW - spec.ageDays * DAY_MS);
    const tracking = spec.tracking ?? true;
    const link = await prisma.lnkify.create({
      data: {
        userId: user.id,
        target: spec.target,
        lnkify: spec.lnkify,
        title: spec.title,
        enableTracking: tracking,
        domainId: spec.onCustomDomain ? verifiedDomain.id : null,
        ...(spec.rules ? { rules: spec.rules } : {}),
        createdAt,
        updatedAt: createdAt,
      },
    });

    if (!tracking) continue;

    // Scale hits by how long the link has existed so older links look busier.
    const count = Math.round(spec.baseHits * (0.6 + rng() * 0.5));
    const hits = Array.from({ length: count }, () => {
      const country = pick(COUNTRIES);
      const device = pick(DEVICES);
      const [osName, osVer] = device.os[randInt(0, device.os.length - 1)]!;
      const [brName, brVer] = device.browser[randInt(0, device.browser.length - 1)]!;
      return {
        lnkifyId: link.id,
        ip: randomIp(),
        type: device.type,
        channel: pick(CHANNELS),
        locationName: `${country.city}, ${country.name}`,
        locationCity: country.city,
        locationCountryName: country.name,
        locationCountryCode: country.code,
        locationContinentName: country.continent[0],
        locationContinentCode: country.continent[1],
        browserName: brName,
        browserVersion: brVer,
        OSName: osName,
        OSVersion: osVer,
        createdAt: new Date(randomHitTime(createdAt.getTime())),
      };
    });
    await prisma.hits.createMany({ data: hits });
    await prisma.lnkify.update({ where: { id: link.id }, data: { hitCount: hits.length } });
    totalHits += hits.length;
    console.log(`  ↳ ${spec.lnkify.padEnd(14)} ${hits.length} hits`);
  }

  /* Webhook + deliveries across the fortnight */
  const webhook = await prisma.webhook.create({
    data: {
      userId: user.id,
      url: "https://webhook.site/test-endpoint",
      secret: `whsec_${crypto.randomBytes(16).toString("hex")}`,
      events: ["link.created", "link.clicked", "bio.viewed"],
      enabled: true,
      createdAt: new Date(NOW - 15 * DAY_MS),
    },
  });
  const deliveries = Array.from({ length: 40 }, () => {
    const ok = rng() > 0.12;
    const event = pick<string>([["link.clicked", 7], ["link.created", 2], ["bio.viewed", 1]]);
    return {
      webhookId: webhook.id,
      event,
      status: ok ? 200 : pick<number>([[500, 3], [502, 1], [0, 1]]),
      response: ok ? "OK" : "upstream error",
      createdAt: new Date(NOW - rng() * DAYS * DAY_MS),
    };
  });
  await prisma.webhookDelivery.createMany({ data: deliveries });

  /* Link-in-bio page */
  const bio = await prisma.bioPage.create({
    data: {
      userId: user.id,
      slug: "testbrand",
      theme: "midnight",
      title: "Test Brand",
      createdAt: new Date(NOW - 11 * DAY_MS),
    },
  });
  await prisma.bioLink.createMany({
    data: [
      { bioPageId: bio.id, label: "Website", url: "https://example.com", order: 0 },
      { bioPageId: bio.id, label: "Latest blog post", url: "https://example.com/blog", order: 1 },
      { bioPageId: bio.id, label: "Book a demo", url: "https://example.com/demo", order: 2 },
      { bioPageId: bio.id, label: "Follow on X", url: "https://x.com/example", order: 3 },
    ],
  });

  console.log("\n✅ Seed complete");
  console.log("──────────────────────────────────────────────");
  console.log(`  Login email : ${EMAIL}`);
  console.log(`  Password    : ${PASSWORD}`);
  console.log(`  API key     : ${key.secret}`);
  console.log(`  Links       : ${LINKS.length}  (1 on links.testbrand.io)`);
  console.log(`  Hits        : ${totalHits} across ${DAYS} days`);
  console.log(`  Webhook     : ${deliveries.length} deliveries`);
  console.log(`  Bio page    : lnkify.io/bio/testbrand`);
  console.log("──────────────────────────────────────────────");
  console.log("  ⚠ The API key is shown once — copy it now.");
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());

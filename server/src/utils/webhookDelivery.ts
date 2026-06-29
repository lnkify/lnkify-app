import type { PrismaClient } from "@prisma/client";
import crypto from "crypto";
import dns from "dns/promises";
import { logger } from "./logger";
import { mapWithConcurrency } from "./concurrency";

const MAX_RETRIES = 3;
const RETRY_DELAYS = [1000, 5000, 25000];
const MAX_RESPONSE_BODY_BYTES = 16384;

async function readResponseBody(response: Response): Promise<string | null> {
  const contentLength = response.headers.get("content-length");
  if (contentLength !== null && parseInt(contentLength, 10) > MAX_RESPONSE_BODY_BYTES) {
    return null;
  }
  try {
    const reader = response.body?.getReader();
    if (!reader) return null;
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read() as { done: boolean; value?: Uint8Array };
      if (done) break;
      if (value) {
        total += value.length;
        if (total > MAX_RESPONSE_BODY_BYTES) {
          void reader.cancel();
          return null;
        }
        chunks.push(value);
      }
    }
    const decoder = new TextDecoder();
    const text = chunks.map(c => decoder.decode(c, { stream: true })).join("") + decoder.decode();
    return text || null;
  } catch {
    return null;
  }
}

function isPrivateIP(hostname: string): boolean {
  const privateRanges = [
    /^127\./, /^10\./, /^172\.(1[6-9]|2\d|3[01])\./, /^192\.168\./,
    /^0\./, /^169\.254\./, /^::1$/, /^fc00:/, /^fd00:/, /^fe80:/,
    /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./,
  ];

  const normalized = hostname.startsWith("[") && hostname.endsWith("]")
    ? hostname.slice(1, -1)
    : hostname;

  if (normalized === "localhost" || normalized === "0.0.0.0" || normalized === "::1" || normalized === "127.0.0.1") {
    return true;
  }

  return privateRanges.some(r => r.test(normalized));
}

export function validateWebhookUrl(url: string): void {
  try {
    const parsed = new URL(url);
    if (!["http:", "https:"].includes(parsed.protocol)) {
      throw new Error("Webhook URL must use HTTP or HTTPS");
    }
    if (isPrivateIP(parsed.hostname)) {
      throw new Error("Webhook URL must not point to a private/loopback address");
    }
  } catch (err) {
    if (err instanceof Error) throw err;
    throw new Error("Invalid webhook URL");
  }
}

function signPayload(payload: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(payload).digest("hex");
}

// Resolve a hostname to all of its A/AAAA addresses. Overridable so unit tests
// can exercise delivery logic without real DNS (and so SSRF tests can simulate
// a rebind). Production uses the real resolver.
export type HostResolver = (hostname: string) => Promise<string[]>;
const defaultHostResolver: HostResolver = async (hostname) => {
  const addresses = await dns.lookup(hostname, { all: true });
  return addresses.map((a) => a.address);
};
let hostResolver: HostResolver = defaultHostResolver;

// Test hook: inject a resolver (or pass null to restore the real one).
export function __setWebhookHostResolver(resolver: HostResolver | null): void {
  hostResolver = resolver ?? defaultHostResolver;
}

// Guard against DNS rebinding: a hostname that passed the private-IP check at
// creation time can later resolve to a private/loopback address. Resolve at
// delivery time and reject if ANY resolved address is in a private range.
// Throws so the caller records a failed delivery rather than hitting an
// internal service.
async function assertPublicHost(hostname: string): Promise<void> {
  // A literal IP in the URL is checked directly (no DNS lookup needed).
  if (isPrivateIP(hostname)) {
    throw new Error("Webhook host resolves to a private/loopback address");
  }
  let addresses: string[];
  try {
    addresses = await hostResolver(hostname);
  } catch {
    throw new Error("Webhook host could not be resolved");
  }
  for (const address of addresses) {
    if (isPrivateIP(address)) {
      throw new Error("Webhook host resolves to a private/loopback address");
    }
  }
}

export async function deliverWebhook(
  prisma: PrismaClient,
  webhookId: string,
  event: string,
  data: Record<string, unknown>,
): Promise<void> {
  const webhook = await prisma.webhook.findUnique({ where: { id: webhookId } });
  if (!webhook || !webhook.enabled) return;

  const payload = JSON.stringify({
    event,
    timestamp: new Date().toISOString(),
    data,
  });

  const signature = signPayload(payload, webhook.secret);

  let lastError: string | undefined;
  let status = 0;

  // Resolve + validate the host ONCE before the retry loop (not per attempt). A
  // host that resolves to a private/loopback address won't become public across
  // retries, so revalidating each attempt only wastes DNS lookups. native fetch
  // re-resolves, so a tiny TOCTOU window remains; redirect: "manual" plus this
  // check covers the practical attack (a pinned-IP dispatcher would fully close
  // it — tracked separately).
  try {
    await assertPublicHost(new URL(webhook.url).hostname);
  } catch (err: unknown) {
    lastError = err instanceof Error ? err.message : "Invalid webhook host";
    await prisma.webhookDelivery.create({
      data: { webhookId, event, status: 0, response: lastError },
    });
    logger.warn({ webhookId, event, lastError }, "webhook delivery blocked: host failed SSRF validation");
    return;
  }

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    if (attempt > 0) {
      await new Promise(resolve => setTimeout(resolve, RETRY_DELAYS[attempt - 1]));
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);

      let response: Response;
      try {
        // redirect: "manual" — the destination is validated against private IP
        // ranges at creation, but a 3xx could still bounce the request to an
        // internal service (SSRF). Don't follow redirects; treat them as failures.
        response = await fetch(webhook.url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Lnkify-Signature": signature,
            "X-Lnkify-Event": event,
          },
          body: payload,
          redirect: "manual",
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timeout);
      }
      status = response.status;

      if (response.ok) {
        const respText = await readResponseBody(response);
        await prisma.webhookDelivery.create({
          data: {
            webhookId,
            event,
            status,
            response: respText,
          },
        });
        return;
      }

      lastError = `HTTP ${status}`;
      if (status >= 400 && status < 500 && status !== 429) break;
    } catch (err: unknown) {
      lastError = err instanceof Error ? err.message : "Unknown error";
    }
  }

  await prisma.webhookDelivery.create({
    data: {
      webhookId,
      event,
      status: status || 0,
      response: lastError ?? null,
    },
  });

  logger.warn({ webhookId, event, lastError }, "webhook delivery failed after retries");
}

export async function fireEvent(
  prisma: PrismaClient,
  ownerUserId: string,
  event: string,
  data: Record<string, unknown>,
): Promise<void> {
  const webhooks = await prisma.webhook.findMany({
    where: { userId: ownerUserId, enabled: true, events: { has: event } },
  });

  await mapWithConcurrency(webhooks, 5, async (w) => {
    await deliverWebhook(prisma, w.id, event, data).catch(() => {});
  });
}

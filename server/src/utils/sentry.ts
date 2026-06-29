import * as Sentry from "@sentry/node";
import { env } from "./env";

export function initSentry(): void {
  if (!env.SENTRY_DSN) return;

  Sentry.init({
    dsn: env.SENTRY_DSN,
    ...(env.NODE_ENV ? { environment: env.NODE_ENV } : {}),
    tracesSampleRate: env.NODE_ENV === "production" ? 0.1 : 1.0,
    integrations: [Sentry.expressIntegration()],
  });
}

export { Sentry };

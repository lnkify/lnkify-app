import type { Request, Response, NextFunction } from "express";
import type { RateLimitStore } from "../utils/rateLimit/store";
import { logger } from "../utils/logger";
import { parse, visit, Kind, OperationTypeNode } from "graphql";

const AUTH_MUTATION_NAMES = new Set(["login", "signup", "resetPassword"]);

function isAuthOperation(req: Request): boolean {
  try {
    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== "object") return false;

    const opName = body.operationName;
    if (typeof opName === "string" && AUTH_MUTATION_NAMES.has(opName.toLowerCase())) {
      return true;
    }

    const query = body.query;
    if (typeof query !== "string") return false;

    try {
      const doc = parse(query);
      let found = false;
      visit(doc, {
        OperationDefinition(node) {
          if (node.operation === OperationTypeNode.MUTATION) {
            for (const sel of node.selectionSet.selections) {
              if (sel.kind === Kind.FIELD && AUTH_MUTATION_NAMES.has(sel.name.value)) {
                found = true;
              }
            }
          }
        },
      });
      if (found) return true;
    } catch {
      // Parse failed — fail closed and rate-limit the request. A malformed
      // query that reaches this middleware is likely probing auth endpoints.
      return true;
    }

    return false;
  } catch {
    return false;
  }
}

export interface AuthRateLimitOptions {
  store: RateLimitStore;
  windowMs: number;
  limit: number;
  hourWindowMs: number;
  hourLimit: number;
}

export function authRateLimitMiddleware(options: AuthRateLimitOptions) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!isAuthOperation(req)) {
      return next();
    }

    const ip = req.ip ?? "unknown";
    const minuteKey = `auth:minute:ip:${ip}`;
    const hourKey = `auth:hour:ip:${ip}`;

    Promise.all([
      options.store.hit(minuteKey, options.limit, options.windowMs),
      options.store.hit(hourKey, options.hourLimit, options.hourWindowMs),
    ]).then(([minuteResult, hourResult]) => {
      const remaining = Math.min(minuteResult.remaining, hourResult.remaining);
      const resetAt = Math.min(minuteResult.resetAt, hourResult.resetAt);

      res.setHeader("RateLimit-Limit", Math.min(options.limit, options.hourLimit));
      res.setHeader("RateLimit-Remaining", remaining);
      res.setHeader("RateLimit-Reset", Math.ceil(resetAt / 1000));

      if (!minuteResult.allowed || !hourResult.allowed) {
        const retryAfter = Math.max(
          Math.ceil((minuteResult.resetAt - Date.now()) / 1000),
          Math.ceil((hourResult.resetAt - Date.now()) / 1000),
        );
        res.setHeader("Retry-After", retryAfter);
        res.status(429).json({
          errors: [{ message: "Too many authentication attempts. Please try again later." }],
        });
        return;
      }

      next();
    }).catch((err: unknown) => {
      logger.error({ err }, "auth rate limit error — failing closed");
      if (!res.headersSent) {
        res.status(503).json({ errors: [{ message: "Service temporarily unavailable." }] });
      }
    });
  };
}

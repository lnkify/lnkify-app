import type { Request, Response, NextFunction } from "express";
import type { RateLimitStore } from "../utils/rateLimit/store";
import { logger } from "../utils/logger";

interface RateLimitOptions {
  store: RateLimitStore;
  bucketKey: (req: Request) => string;
  limit: number | ((req: Request) => number | Promise<number>);
  windowMs: number;
}

export function rateLimitMiddleware(options: RateLimitOptions) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const key = options.bucketKey(req);
    const limit = typeof options.limit === "function" ? options.limit(req) : options.limit;
    Promise.resolve(limit).then((resolvedLimit) => {
      return options.store.hit(key, resolvedLimit, options.windowMs).then((result) => {
        res.setHeader("RateLimit-Limit", resolvedLimit);
        res.setHeader("RateLimit-Remaining", result.remaining);
        res.setHeader("RateLimit-Reset", Math.ceil(result.resetAt / 1000));

        if (!result.allowed) {
          res.setHeader("Retry-After", Math.ceil((result.resetAt - Date.now()) / 1000));
          res.status(429).json({
            errors: [{ message: "Too many requests. Please try again later." }],
          });
          return;
        }

        next();
      });
    }).catch((err: unknown) => {
      // Fail CLOSED: a throwing limiter store provides no protection, so letting
      // the request through would silently disable rate limiting under store
      // failure (the exact window an attacker would target). Return 503 instead.
      logger.error({ err }, "rate limit error — failing closed");
      if (!res.headersSent) {
        res.status(503).json({ errors: [{ message: "Service temporarily unavailable." }] });
      }
    });
  };
}

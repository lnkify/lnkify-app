import type { AuthResult } from "../utils/auth";
import type { Entitlements } from "../billing/entitlements";

declare global {
  namespace Express {
    interface Request {
      auth?: AuthResult & {
        token?: string;
        clientId?: string;
        scopes?: string[];
        extra?: Record<string, unknown>;
      };
      // Resolved once in the /graphql auth middleware and reused by the
      // rate-limit bucket and the Apollo context, so an authenticated request
      // loads its subscription a single time. Undefined for anonymous requests.
      entitlements?: Entitlements | null;
    }
  }
}

export {};

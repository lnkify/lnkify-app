/**
 * Single source of truth for the JWT in localStorage (mirrors the existing
 * client's token handling so sessions are interchangeable during migration).
 *
 * ═══════════════════ SECURITY WARNING ═══════════════════
 *
 * JWTs stored in localStorage are accessible to any JavaScript running on the
 * same origin via `localStorage.getItem()`. A successful XSS payload can
 * exfiltrate the token, giving the attacker full session access.
 *
 * Current defense-in-depth mitigations:
 *  1. server/src/index.ts:96-99 — Strict CSP with `script-src 'none'`
 *     (API responses are JSON/bio-pages; no inline scripts allowed).
 *  2. app/nginx.conf:19 — CSP header for the SPA build.
 *  3. web/nginx.conf:17 — CSP header for the marketing site.
 *
 * Future migration path:
 *  - Move to httpOnly cookie-based sessions with SameSite=Strict, backed by
 *    refresh-token rotation. This eliminates JavaScript access to the token
 *    entirely and is the industry-standard approach for SPAs.
 *  - Requires server-side changes:
 *    a. Auth resolvers issue httpOnly cookies instead of JWT in response body.
 *    b. Add a POST /auth/refresh endpoint for transparent token rotation.
 *    c. Apollo Client attaches credentials: "include" on fetch requests.
 *
 * Until then, CSP + input sanitization are the primary XSS mitigations.
 * Do NOT add any other localStorage-based side channels for auth data.
 * ════════════════════════════════════════════════════════════
 */
const KEY = "token";

export function getToken(): string | null {
  return localStorage.getItem(KEY);
}

export function setToken(token: string): void {
  localStorage.setItem(KEY, token);
}

export function clearToken(): void {
  localStorage.removeItem(KEY);
}

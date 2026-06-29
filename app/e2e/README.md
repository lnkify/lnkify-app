# E2E tests (Playwright)

Browser-driven tests that exercise the dashboard's full UI/UX: login, every
screen, and logout.

## Prerequisites

These drive the real app against a real backend, so before running:

1. **Backend** running on `:4000` (GraphQL at `/graphql`) with a database.
2. **Seeded test account.** From `server/`:
   ```sh
   TEST_EMAIL=test@test.com TEST_PASSWORD=Test123! pnpm seed:test
   ```
3. App env (`app/.env`) pointing `VITE_API_URL` at the backend, e.g.
   `http://localhost:4000/graphql`.

The Vite dev server is started automatically by Playwright (`webServer`), and an
already-running dev server on `:5173` is reused.

## Run

```sh
pnpm --filter lnkify-app exec playwright install chromium   # first time only
pnpm --filter lnkify-app test:e2e
pnpm --filter lnkify-app test:e2e:ui        # interactive
pnpm --filter lnkify-app exec playwright show-report
```

## Config

Override target and credentials via env:

| Var | Default |
|---|---|
| `E2E_BASE_URL` | `http://localhost:5173` |
| `E2E_EMAIL` | `test@test.com` |
| `E2E_PASSWORD` | `Test123!` |

Unit tests (Vitest) live under `src/**/*.test.{ts,tsx}` and are excluded from
this directory; these `.spec.ts` files run only under Playwright.

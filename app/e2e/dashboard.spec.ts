import { test, expect, type BrowserContext, type Page, type ConsoleMessage } from "@playwright/test";

/**
 * Full UI/UX walkthrough of the dashboard: login, every screen, logout.
 *
 * Preconditions (see e2e/README.md):
 *   - GraphQL backend running on :4000
 *   - a seeded account (defaults match `pnpm --filter server seed:test`)
 */
const EMAIL = process.env.E2E_EMAIL ?? "test@test.com";
const PASSWORD = process.env.E2E_PASSWORD ?? "Test123!";

let context: BrowserContext;
let page: Page;

// Collect runtime problems across the whole session.
const consoleErrors: string[] = [];
const pageErrors: string[] = [];

function ignore(text: string): boolean {
  // Noise unrelated to app correctness (4xx resource fetches, favicon, etc.).
  return /favicon|net::ERR_|Failed to load resource: the server responded with a status of 4/.test(text);
}

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  page = await context.newPage();
  page.on("console", (m: ConsoleMessage) => {
    if (m.type() === "error" && !ignore(m.text())) consoleErrors.push(m.text());
  });
  page.on("pageerror", (e) => pageErrors.push(`${e.name}: ${e.message}`));
});

test.afterAll(async () => {
  await context.close();
});

test("login page renders", async () => {
  await page.goto("/auth");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await expect(page.locator('input[type="email"]')).toBeVisible();
  await expect(page.locator('input[type="password"]')).toBeVisible();
});

test("login with seeded credentials", async () => {
  await page.fill('input[type="email"]', EMAIL);
  await page.fill('input[type="password"]', PASSWORD);
  await page.click('button[type="submit"]');
  // Lands on the links dashboard (path "/").
  await expect(page).toHaveURL(/\/$/, { timeout: 15_000 });
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("heading", { name: "Links" })).toBeVisible();
});

/* Each dashboard screen: navigate via the sidebar nav (real UX), assert the
   URL, that a heading mounted, that no crash boundary rendered, and that
   screen-specific content is present. The seeded account is PRO so every
   plan-gated screen is unlocked. */
const SCREENS: { nav: string; path: string; content: RegExp }[] = [
  { nav: "Links",       path: "/",          content: /Create link|links|localhost\//i },
  { nav: "Analytics",   path: "/analytics", content: /Analytics|clicks|Total|Top/i },
  { nav: "Bulk ops",    path: "/bulk",      content: /Bulk|CSV|import/i },
  { nav: "Domains",     path: "/domains",   content: /testbrand\.io|Domain/i },
  { nav: "Link-in-bio", path: "/bio",       content: /testbrand|bio/i },
  { nav: "Webhooks",    path: "/webhooks",  content: /webhook\.site|Webhook/i },
  { nav: "API Keys",    path: "/api-keys",  content: /Seed test key|API key/i },
  { nav: "MCP",         path: "/mcp",       content: /MCP|Model Context|endpoint/i },
  { nav: "Billing",     path: "/billing",   content: /Pro|Plan|Usage|Billing/i },
  { nav: "Settings",    path: "/settings",  content: new RegExp(EMAIL.replace(".", "\\."), "i") },
];

for (const s of SCREENS) {
  test(`nav → ${s.nav}`, async () => {
    const navBtn = page.getByRole("button", { name: s.nav, exact: true }).first();
    if (await navBtn.count()) {
      await navBtn.click();
    } else {
      await page.goto(s.path);
    }
    await expect(page).toHaveURL(new RegExp(s.path === "/" ? "/$" : s.path.replace("/", "\\/")));
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("heading").first()).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/Something went wrong|Application error|Unexpected error/i)).toHaveCount(0);
    await expect(page.getByText(s.content).first()).toBeVisible({ timeout: 10_000 });
  });
}

test("logout returns to auth", async () => {
  // The sidebar footer has an icon-only sign-out button (accessible name from
  // its title attribute).
  const signOut = page.getByRole("button", { name: /sign out/i }).first();
  await expect(signOut).toBeVisible();
  await signOut.click();
  await expect(page).toHaveURL(/\/auth/, { timeout: 10_000 });
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
});

test("no uncaught errors during session", () => {
  // console.error noise is logged but not fatal; uncaught exceptions are.
  if (consoleErrors.length) console.log("console.error seen:\n  " + consoleErrors.join("\n  "));
  expect(pageErrors, `uncaught page errors:\n${pageErrors.join("\n")}`).toEqual([]);
});

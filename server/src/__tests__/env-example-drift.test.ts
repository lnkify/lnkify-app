import { describe, it } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";

const examplePath = path.resolve(__dirname, "..", "..", ".env.example");
const envTsPath = path.resolve(__dirname, "..", "utils", "env.ts");

void describe("env example drift check", () => {
  const exampleSrc = fs.readFileSync(examplePath, "utf-8");

  void it("parses without error", () => {
    assert.ok(exampleSrc.length > 0, ".env.example should not be empty");
  });

  void it("all env.ts getters that read process.env are documented in .env.example", () => {
    const envTs = fs.readFileSync(envTsPath, "utf-8");

    const envVarsInCode = new Set<string>();
    const processEnvRe = /\bprocess\.env\.(\w+)/g;
    for (const m of envTs.matchAll(processEnvRe)) {
      if (m[1]) envVarsInCode.add(m[1]);
    }
    const requiredRe = /required\(["'](\w+)["']\)/g;
    for (const m of envTs.matchAll(requiredRe)) {
      if (m[1]) envVarsInCode.add(m[1]);
    }

    const envVarsInExample = new Set<string>();
    const exampleKeyRe = /^#?\s*(\w+)=/gm;
    for (const m of exampleSrc.matchAll(exampleKeyRe)) {
      if (m[1]) envVarsInExample.add(m[1]);
    }

    const keysWhitelisted = new Set([
      // Compose-only; populated via secrets, not standalone .env
      "STRIPE_SECRET_KEY",
      "STRIPE_WEBHOOK_SECRET",
      "CADDY_TLS_CHECK_SECRET",
      "REDIS_URL",
      // Populated by container entrypoint from /run/secrets/*_FILE:
      // server/secrets.env maps *_FILE entries to their corresponding env vars
      "JWT_SECRET",
      "APIKEY_PEPPER",
      // Optional external-service keys; documented as commented-out examples
      "SENTRY_DSN",
      "IPREGISTRY_API_KEY",
      // Build-time env; compose-only
      "MCP_SCOPES",
    ]);

    const missing: string[] = [];
    for (const key of envVarsInCode) {
      if (envVarsInExample.has(key)) continue;
      if (keysWhitelisted.has(key)) continue;
      missing.push(key);
    }

    assert.deepStrictEqual(
      missing,
      [],
      `env.ts reads these process.env keys that are not documented in .env.example:\n  ${missing.join("\n  ")}\n\n` +
        `Add them to server/.env.example (commented out if optional).`,
    );
  });

  void it(".env.example does not contain stale keys absent from env.ts", () => {
    const envTs = fs.readFileSync(envTsPath, "utf-8");

    const envVarsInCode = new Set<string>();
    const processEnvRe = /\bprocess\.env\.(\w+)/g;
    for (const m of envTs.matchAll(processEnvRe)) {
      if (m[1]) envVarsInCode.add(m[1]);
    }
    const requiredRe = /required\(["'](\w+)["']\)/g;
    for (const m of envTs.matchAll(requiredRe)) {
      if (m[1]) envVarsInCode.add(m[1]);
    }

    const envVarsInExample = new Set<string>();
    const exampleKeyRe = /^#?\s*(\w+)=/gm;
    for (const m of exampleSrc.matchAll(exampleKeyRe)) {
      if (m[1]) envVarsInExample.add(m[1]);
    }

    const documentedButNotInCode: string[] = [];
    for (const key of envVarsInExample) {
      if (envVarsInCode.has(key)) continue;
      documentedButNotInCode.push(key);
    }

    assert.deepStrictEqual(
      documentedButNotInCode,
      [],
      `.env.example documents these keys that env.ts never reads:\n  ${documentedButNotInCode.join("\n  ")}\n\n` +
        `Remove stale entries from server/.env.example.`,
    );
  });
});

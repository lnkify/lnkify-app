import { describe, it } from "node:test";
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { env } from "../env";

function parseEnvExampleKeys(filePath: string): Set<string> {
  const raw = readFileSync(filePath, "utf-8");
  const keys = new Set<string>();
  for (const rawLine of raw.split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) {
      const m = line.match(/^#\s*([A-Z][A-Z0-9_]+)\s*=\s*/);
      if (m && m[1]) keys.add(m[1]);
      continue;
    }
    const eq = line.indexOf("=");
    if (eq > 0) keys.add(line.slice(0, eq));
  }
  return keys;
}

function getEnvGetterNames(): Set<string> {
  const names = Object.keys(Object.getOwnPropertyDescriptors(env)).filter(
    (n) => typeof Object.getOwnPropertyDescriptor(env, n)?.get === "function",
  );
  return new Set(names);
}

void describe("env.ts ↔ server/.env.example sync", () => {
  const examplePath = join(__dirname, "..", "..", "..", ".env.example");
  const exampleKeys = parseEnvExampleKeys(examplePath);
  const getterNames = getEnvGetterNames();

  const missingFromExample = [...getterNames]
    .filter((k) => !exampleKeys.has(k))
    .sort();
  const extraInExample = [...exampleKeys]
    .filter((k) => !getterNames.has(k))
    .sort();

  void it("has every env.ts getter documented in server/.env.example", () => {
    assert.deepEqual(missingFromExample, [], [
      "Missing from server/.env.example:",
      ...missingFromExample.map((k) => `  - ${k}`),
    ].join("\n"));
  });

  void it("has no undocumented keys in server/.env.example", () => {
    assert.deepEqual(extraInExample, [], [
      "Extra in server/.env.example (no getter in env.ts):",
      ...extraInExample.map((k) => `  - ${k}`),
    ].join("\n"));
  });
});

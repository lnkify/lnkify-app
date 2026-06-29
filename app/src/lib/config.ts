const stripTrailing = (u: string): string => u.replace(/\/+$/, "");

function requireEnv(name: string): string {
  const v = (import.meta.env as Record<string, string | undefined>)[name];
  if (!v) throw new Error(`${name} is required at build time — set it in your .env or Docker build args.`);
  return v;
}

const _API_URL = requireEnv("VITE_API_URL");
const _MCP_URL = requireEnv("VITE_MCP_URL");
const _PUBLIC_BASE_URL = requireEnv("VITE_PUBLIC_BASE_URL");

export const API_URL = _API_URL;
export const MCP_URL = `${stripTrailing(_MCP_URL)}/`;
export const PUBLIC_BASE_URL = stripTrailing(_PUBLIC_BASE_URL);
export const PUBLIC_HOST = new URL(PUBLIC_BASE_URL).hostname;
export const BIO_BASE = `${PUBLIC_BASE_URL}/bio`;

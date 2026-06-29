import { isIP } from "node:net";

function expandIPv6(ip: string): string {
  const parts = ip.split("::");
  if (parts.length === 1) return ip;

  const left = parts[0] ? parts[0].split(":").filter(Boolean) : [];
  const right = parts[1] ? parts[1].split(":").filter(Boolean) : [];
  const missing = 8 - left.length - right.length;
  const middle = Array<string>(missing).fill("0");

  return [...left, ...middle, ...right].join(":");
}

export function anonymizeIp(ip: string): string {
  if (!ip) return ip;

  if (isIP(ip) === 4) {
    return ip.split(".").slice(0, 3).join(".") + ".0";
  }

  if (isIP(ip) === 6) {
    const full = expandIPv6(ip);
    return full.split(":").slice(0, 3).join(":") + "::";
  }

  return ip;
}

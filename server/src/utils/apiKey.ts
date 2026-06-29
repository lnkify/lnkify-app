import crypto from "crypto";
import { env } from "./env";

const PREFIX = "lf_live_";
const RANDOM_BYTES = 24;
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

function base62(bytes: Buffer): string {
  let num = BigInt("0x" + bytes.toString("hex"));
  let result = "";
  while (num > 0n) {
    result = ALPHABET[Number(num % 62n)] + result;
    num /= 62n;
  }
  return result.padStart(32, ALPHABET[0]);
}

export function generateApiKey(): { secret: string; hashedKey: string; prefix: string; last4: string } {
  const randomBytes = crypto.randomBytes(RANDOM_BYTES);
  const randomPart = base62(randomBytes);
  const secret = PREFIX + randomPart;
  const hashedKey = hashApiKey(secret);
  const prefix = PREFIX + randomPart.slice(0, 6);
  const last4 = randomPart.slice(-4);
  return { secret, hashedKey, prefix, last4 };
}

export function hashApiKey(secret: string): string {
  return crypto.createHmac("sha256", env.APIKEY_PEPPER).update(secret).digest("hex");
}

import { createHmac } from "node:crypto";
import { QR_TOKEN_TTL_SECONDS, getQrJwtSecret } from "./env";

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // without 0/O and 1/I/L
const CODE_LENGTH = 10;

/**
 * A short code a member can read out when the camera fails. It is computed from the member and the
 * current minute, so nothing is stored and every server instance gets the same answer.
 */
export function manualCode(userId: string, now = Date.now()): string {
  const minute = Math.floor(now / (QR_TOKEN_TTL_SECONDS * 1000));
  const mac = createHmac("sha256", getQrJwtSecret()).update(`manual-code:${userId}:${minute}`).digest();
  return Array.from(mac.subarray(0, CODE_LENGTH), (b) => ALPHABET[b % ALPHABET.length]).join("");
}

/**
 * The member whose code this is, or null. The previous minute counts too, so a code never dies right after it appears.
 * shortcut: tries every candidate, fine for thousands of members; store codes in a table beyond that.
 */
export function userIdForManualCode(code: string, userIds: string[], now = Date.now()): string | null {
  const previous = now - QR_TOKEN_TTL_SECONDS * 1000;
  return userIds.find((id) => manualCode(id, now) === code || manualCode(id, previous) === code) ?? null;
}

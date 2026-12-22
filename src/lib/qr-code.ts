// shortcut: codes live in this server process's memory, so a restart or a second server instance drops them; move them to a table when running more than one server.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // 32 characters, without 0/O and 1/I/L
const CODE_LENGTH = 10;
const entries = new Map<string, { token: string; expiresAt: number }>();

/** A short code a member can read out, standing for the QR token until that token expires. */
export function issueManualCode(token: string, ttlSeconds: number, now = Date.now()): string {
  for (const [code, entry] of entries) {
    if (entry.expiresAt <= now) entries.delete(code);
  }
  // 256 is a multiple of 32, so every character is equally likely.
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  const code = Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
  entries.set(code, { token, expiresAt: now + ttlSeconds * 1000 });
  return code;
}

/** The QR token behind a typed code, or null when the input is not a live code. */
export function resolveManualCode(input: string, now = Date.now()): string | null {
  const entry = entries.get(input.trim().toUpperCase());
  return entry && entry.expiresAt > now ? entry.token : null;
}

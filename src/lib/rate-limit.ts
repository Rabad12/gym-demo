// shortcut: counts in this server instance's memory, so each Vercel instance has its own count
// and a restart clears it; move to a shared store (e.g. Redis) when real abuse shows up.
const hits = new Map<string, number[]>();
const MAX_KEYS = 10_000;

/** True when `key` already made `limit` calls in the last `windowMs`; otherwise records this call. */
export function rateLimited(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return true;
  }
  if (hits.size >= MAX_KEYS) hits.clear(); // keeps memory bounded under a flood of new addresses
  recent.push(now);
  hits.set(key, recent);
  return false;
}

export function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
}

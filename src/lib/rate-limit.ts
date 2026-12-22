// shortcut: counts in this server instance's memory, so each Vercel instance has its own count
// and a restart clears it; move to a shared store (e.g. Redis) when real abuse shows up.
const hits = new Map<string, { times: number[]; expiresAt: number }>();
const MAX_KEYS = 10_000;

/** True when `key` already made `limit` calls in the last `windowMs`; otherwise records this call. */
export function rateLimited(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
  const entry = hits.get(key);
  const recent = (entry?.times ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    hits.set(key, { times: recent, expiresAt: recent[recent.length - 1] + windowMs });
    return true;
  }
  if (hits.size >= MAX_KEYS && !entry) {
    for (const [k, v] of hits) {
      if (v.expiresAt <= now) hits.delete(k);
    }
    if (hits.size >= MAX_KEYS) hits.clear(); // keeps memory bounded under a flood of active keys
  }
  recent.push(now);
  hits.set(key, { times: recent, expiresAt: now + windowMs });
  return false;
}

export function clientIp(req: Request): string {
  // Prefer headers overwritten by the edge/proxy; fall back to the rightmost XFF entry appended by it.
  return (
    req.headers.get("x-vercel-forwarded-for")?.split(",")[0].trim() ||
    req.headers.get("cf-connecting-ip")?.trim() ||
    req.headers.get("x-real-ip")?.trim() ||
    req.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ||
    "unknown"
  );
}

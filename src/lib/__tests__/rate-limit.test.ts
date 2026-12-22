import { describe, expect, it } from "vitest";
import { clientIp, rateLimited } from "../rate-limit";

describe("rateLimited", () => {
  it("lets the first calls through, refuses the next, and forgets them after the window", () => {
    const t = 1_000_000;
    const key = `test-${Math.random()}`;
    expect([1, 2, 3].map(() => rateLimited(key, 3, 60_000, t))).toEqual([false, false, false]);
    expect(rateLimited(key, 3, 60_000, t + 1)).toBe(true);
    expect(rateLimited(key, 3, 60_000, t + 60_001)).toBe(false);
  });

  it("counts each key on its own", () => {
    const t = 1_000_000;
    expect(rateLimited("a-" + t, 1, 60_000, t)).toBe(false);
    expect(rateLimited("b-" + t, 1, 60_000, t)).toBe(false);
  });
});

describe("clientIp", () => {
  it("prefers proxy-overwritten headers and falls back to the rightmost forwarded address", () => {
    const xff = new Request("http://x", { headers: { "x-forwarded-for": "9.9.9.9, 1.2.3.4" } });
    const real = new Request("http://x", { headers: { "x-real-ip": "5.6.7.8", "x-forwarded-for": "9.9.9.9" } });
    expect(clientIp(xff)).toBe("1.2.3.4");
    expect(clientIp(real)).toBe("5.6.7.8");
    expect(clientIp(new Request("http://x"))).toBe("unknown");
  });
});

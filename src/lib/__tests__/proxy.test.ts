import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const getClaims = vi.fn();
vi.mock("@supabase/ssr", () => ({ createServerClient: () => ({ auth: { getClaims } }) }));

const { proxy } = await import("@/proxy");
const visit = (path: string) => proxy(new NextRequest(`https://gym.test${path}`));

beforeEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://sb.test";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
});

describe("proxy auth pages", () => {
  it("sends a logged-in user from /register and /login to the dashboard", async () => {
    getClaims.mockResolvedValue({ data: { claims: { sub: "u1" } } });
    for (const path of ["/register", "/login"]) {
      const res = await visit(path);
      expect(res.status).toBe(307);
      expect(res.headers.get("location")).toBe("https://gym.test/dashboard");
    }
  });

  it("lets a logged-out user open /login", async () => {
    getClaims.mockResolvedValue({ data: null });
    const res = await visit("/login");
    expect(res.headers.get("location")).toBeNull();
  });
});

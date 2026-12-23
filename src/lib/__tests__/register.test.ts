import { beforeEach, describe, expect, it, vi } from "vitest";

const signUp = vi.fn();
const syncSupabaseUserToDb = vi.fn();
const releaseDeletedEmail = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({ auth: { signUp } }),
}));
vi.mock("@/lib/auth", () => ({
  syncSupabaseUserToDb,
  AuthError: class AuthError extends Error {},
}));
vi.mock("@/lib/account", () => ({ releaseDeletedEmail }));

const { POST } = await import("@/app/api/auth/register/route");

const post = (body: unknown, ip: string) =>
  POST(
    new Request("http://test/api/auth/register", {
      method: "POST",
      headers: { "x-real-ip": ip },
      body: JSON.stringify(body),
    })
  );

beforeEach(() => {
  vi.clearAllMocks();
  signUp.mockResolvedValue({ data: { user: { id: "u-1", email: "b@x.id" }, session: {} }, error: null });
  syncSupabaseUserToDb.mockResolvedValue({ id: "u-1", role: "MEMBER" });
});

describe("POST /api/auth/register", () => {
  it("rejects passwords shorter than 8 characters", async () => {
    const res = await post({ fullName: "Budi", email: "b@x.id", password: "1234567" }, "10.0.0.1");
    expect(res.status).toBe(400);
    expect(signUp).not.toHaveBeenCalled();
  });

  it("returns 409 when an active account already uses the email", async () => {
    signUp.mockResolvedValue({ data: { user: null, session: null }, error: { message: "User already registered" } });
    const res = await post({ fullName: "Budi", email: "b@x.id", password: "password123" }, "10.0.0.2");
    expect(res.status).toBe(409);
  });

  it("releases a previously deleted account's email before signing up", async () => {
    const res = await post({ fullName: "Budi", email: "b@x.id", password: "password123" }, "10.0.0.3");
    expect(res.status).toBe(201);
    expect(releaseDeletedEmail).toHaveBeenCalledWith("b@x.id");
    expect(releaseDeletedEmail.mock.invocationCallOrder[0]).toBeLessThan(signUp.mock.invocationCallOrder[0]);
    expect(syncSupabaseUserToDb).toHaveBeenCalledOnce();
  });

  it("creates no member until the email is confirmed", async () => {
    signUp.mockResolvedValue({ data: { user: { id: "u-1", email: "b@x.id" }, session: null }, error: null });
    const res = await post({ fullName: "Budi", email: "b@x.id", password: "password123" }, "10.0.0.4");
    expect(await res.json()).toEqual({ needsConfirmation: true });
    expect(syncSupabaseUserToDb).not.toHaveBeenCalled();
  });
});

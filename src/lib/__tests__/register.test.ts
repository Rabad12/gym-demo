import { beforeEach, describe, expect, it, vi } from "vitest";

const createUser = vi.fn();
const signInWithPassword = vi.fn();
const syncSupabaseUserToDb = vi.fn();
const releaseDeletedEmail = vi.fn();

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({ auth: { admin: { createUser } } }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({ auth: { signInWithPassword } }),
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
  signInWithPassword.mockResolvedValue({ error: null });
  syncSupabaseUserToDb.mockResolvedValue({ id: "u-1", role: "MEMBER" });
});

describe("POST /api/auth/register", () => {
  it("rejects passwords shorter than 8 characters", async () => {
    const res = await post({ fullName: "Budi", email: "b@x.id", password: "1234567" }, "10.0.0.1");
    expect(res.status).toBe(400);
    expect(createUser).not.toHaveBeenCalled();
  });

  it("returns 409 when an active account already uses the email", async () => {
    createUser.mockResolvedValue({
      data: { user: null },
      error: { message: "A user with this email address has already been registered" },
    });
    releaseDeletedEmail.mockResolvedValue(false);

    const res = await post({ fullName: "Budi", email: "b@x.id", password: "password123" }, "10.0.0.2");
    expect(res.status).toBe(409);
    expect(createUser).toHaveBeenCalledOnce();
  });

  it("releases a previously deleted account email and retries once", async () => {
    createUser
      .mockResolvedValueOnce({
        data: { user: null },
        error: { message: "A user with this email address has already been registered" },
      })
      .mockResolvedValueOnce({ data: { user: { id: "u-1", email: "b@x.id" } }, error: null });
    releaseDeletedEmail.mockResolvedValue(true);

    const res = await post({ fullName: "Budi", email: "b@x.id", password: "password123" }, "10.0.0.3");
    expect(res.status).toBe(201);
    expect(releaseDeletedEmail).toHaveBeenCalledWith("b@x.id");
    expect(createUser).toHaveBeenCalledTimes(2);
  });
});

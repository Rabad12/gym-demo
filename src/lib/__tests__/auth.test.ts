import { beforeEach, describe, expect, it, vi } from "vitest";

const findUnique = vi.fn();
const upsert = vi.fn();
const getClaims = vi.fn();
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique, upsert } } }));
vi.mock("@/lib/supabase/server", () => ({
  isSupabaseConfigured: () => true,
  createSupabaseServerClient: async () => ({ auth: { getClaims } }),
}));

const { getCurrentUser, requireRole, requireUser } = await import("../auth");
const login = (aal: string, user_metadata: object = {}) =>
  getClaims.mockResolvedValue({ data: { claims: { sub: "u1", email: "a@x.id", aal, user_metadata } } });

beforeEach(() => {
  vi.clearAllMocks();
});

describe("admin second factor", () => {
  it("refuses an admin who only entered a password", async () => {
    findUnique.mockResolvedValue({ id: "u1", role: "ADMIN", deletedAt: null });
    login("aal1");
    await expect(requireRole(["ADMIN"])).rejects.toMatchObject({ status: 403 });
    await expect(requireUser()).rejects.toMatchObject({ status: 403 });
    login("aal2");
    expect((await requireRole(["ADMIN"])).id).toBe("u1");
  });

  it("does not ask members for it", async () => {
    findUnique.mockResolvedValue({ id: "u1", role: "MEMBER", deletedAt: null });
    login("aal1");
    expect((await requireUser()).id).toBe("u1");
  });
});

it("limits name and phone from sign-up metadata, which anyone can set", async () => {
  findUnique.mockResolvedValue(null);
  upsert.mockImplementation(async ({ create }) => create);
  login("aal1", { full_name: "x".repeat(5000), phone_number: { odd: "value" } });
  const user = await getCurrentUser();
  expect(user?.fullName).toHaveLength(100);
  expect(user?.phoneNumber!.length).toBeLessThanOrEqual(30);
});

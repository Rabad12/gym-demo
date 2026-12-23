import { beforeEach, describe, expect, it, vi } from "vitest";

const db = {
  trainerProfile: { findUnique: vi.fn(), update: vi.fn() },
  user: { update: vi.fn() },
  adminAuditLog: { create: vi.fn() },
  $transaction: vi.fn(),
};
db.$transaction.mockImplementation((fn: (tx: typeof db) => unknown) => fn(db));

const storage = { upload: vi.fn(), remove: vi.fn(), getPublicUrl: vi.fn() };
const adminClient = { storage: { from: () => storage } };

vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/auth", () => ({
  requireRole: vi.fn(async () => ({ id: "a1", role: "ADMIN" })),
  AuthError: class AuthError extends Error {},
}));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => adminClient }));
vi.mock("@/lib/account", () => ({ deletedEmail: (id: string) => `deleted-${id}`, removeSupabaseLogin: vi.fn() }));

const { PATCH } = await import("../../app/api/admin/trainers/[id]/route");

const ctx = { params: Promise.resolve({ id: "t1" }) };
const OLD_URL = "https://x.supabase.co/storage/v1/object/public/trainer-photos/u1-old.jpg";

function editRequest({ rate = "150000", withPhoto = false } = {}) {
  const fd = new FormData();
  fd.set("fullName", "Rizky Pratama");
  fd.set("specialization", "Strength");
  fd.set("hourlyRate", rate);
  if (withPhoto) fd.set("photo", new File(["x"], "new.png", { type: "image/png" }));
  return new Request("http://localhost/test", { method: "PATCH", body: fd });
}

beforeEach(() => {
  vi.clearAllMocks();
  db.trainerProfile.findUnique.mockResolvedValue({
    id: "t1",
    photoUrl: OLD_URL,
    user: { id: "u1", deletedAt: null, email: "a@b.c" },
  });
  storage.upload.mockResolvedValue({ error: null });
  storage.remove.mockResolvedValue({ error: null });
  storage.getPublicUrl.mockReturnValue({ data: { publicUrl: "https://x/new.png" } });
  db.user.update.mockResolvedValue({});
  db.trainerProfile.update.mockResolvedValue({});
});

describe("PATCH /api/admin/trainers/[id] photo", () => {
  it("removes only the new photo when the database write fails, and keeps the old one", async () => {
    db.trainerProfile.update.mockRejectedValue(new Error("db down"));

    const res = await PATCH(editRequest({ withPhoto: true }), ctx);

    expect(res.status).toBe(500);
    expect(storage.remove).toHaveBeenCalledTimes(1);
    const removed = storage.remove.mock.calls[0][0][0] as string;
    expect(removed).toMatch(/^u1-\d+\.png$/);
    expect(removed).not.toContain("u1-old");
  });

  it("removes the old photo only after the database write succeeds", async () => {
    const res = await PATCH(editRequest({ withPhoto: true }), ctx);

    expect(res.status).toBe(200);
    expect(storage.remove).toHaveBeenCalledWith(["u1-old.jpg"]);
  });
});

describe("PATCH /api/admin/trainers/[id] rate", () => {
  it("refuses an hourly rate with decimals before anything is written", async () => {
    const res = await PATCH(editRequest({ rate: "150000.5" }), ctx);

    expect(res.status).toBe(400);
    expect(db.trainerProfile.update).not.toHaveBeenCalled();
  });
});

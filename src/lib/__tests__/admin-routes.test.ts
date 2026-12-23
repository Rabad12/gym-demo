import { beforeEach, describe, expect, it, vi } from "vitest";

const db = {
  user: { findUnique: vi.fn(), update: vi.fn() },
  trainerProfile: { findUnique: vi.fn(), update: vi.fn() },
  trainerBooking: { count: vi.fn() },
  payment: { findUnique: vi.fn(), updateMany: vi.fn() },
  membershipPlan: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
  landingContent: { upsert: vi.fn() },
  adminAuditLog: { create: vi.fn() },
  $transaction: vi.fn(),
};
db.$transaction.mockImplementation((arg: unknown) =>
  typeof arg === "function"
    ? (arg as (t: typeof db) => unknown)(db)
    : Promise.all(arg as unknown[])
);

const deleteUser = vi.fn(async () => ({ error: null }));
const createUser = vi.fn(async () => ({ data: { user: null }, error: { message: "stop here" } }));

vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/auth", () => ({
  requireRole: vi.fn(async () => ({ id: "admin-1", role: "ADMIN" })),
  requireUser: vi.fn(async () => ({ id: "admin-1", role: "ADMIN" })),
  AuthError: class AuthError extends Error {},
}));
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({ auth: { admin: { deleteUser, createUser } }, storage: {} }),
}));

const { DELETE: deleteTrainer } = await import("../../app/api/admin/trainers/[id]/route");
const { POST: createTrainerAccount } = await import("../../app/api/admin/trainers/route");
const { POST: markRefunded } = await import("../../app/api/admin/refunds/[id]/route");
const { PUT: putLanding } = await import("../../app/api/admin/landing/route");
const { PATCH: patchPlan } = await import("../../app/api/memberships/plans/[id]/route");
const { POST: createPlan } = await import("../../app/api/memberships/plans/route");

const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const jsonRequest = (body: unknown) =>
  new Request("http://localhost/test", { method: "PATCH", body: JSON.stringify(body) });

beforeEach(() => {
  vi.clearAllMocks();
});

describe("admin trainer routes", () => {
  it("refuses to delete a trainer who still has active bookings", async () => {
    db.trainerProfile.findUnique.mockResolvedValue({ id: "t1", photoUrl: null, user: { id: "u1", deletedAt: null } });
    db.trainerBooking.count.mockResolvedValue(2);

    const res = await deleteTrainer(new Request("http://localhost/test", { method: "DELETE" }), ctx("t1"));

    expect(res.status).toBe(409);
    expect(deleteUser).not.toHaveBeenCalled();
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it("removes the login and frees the email when a trainer with no bookings is deleted", async () => {
    db.trainerProfile.findUnique.mockResolvedValue({ id: "t1", photoUrl: null, user: { id: "u1", deletedAt: null } });
    db.trainerBooking.count.mockResolvedValue(0);

    const res = await deleteTrainer(new Request("http://localhost/test", { method: "DELETE" }), ctx("t1"));

    expect(res.status).toBe(200);
    expect(db.trainerBooking.count.mock.calls[0][0].where.OR).toEqual([
      { status: "CONFIRMED" },
      { status: "PENDING_PAYMENT", holdExpiresAt: { gt: expect.any(Date) } },
    ]);
    expect(deleteUser).toHaveBeenCalledWith("u1");
    expect(db.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ email: "deleted-u1@deleted.invalid" }) })
    );
  });

  it("rejects non-HTTPS landing image URLs", async () => {
    const req = (imageUrl: string) =>
      putLanding(
        new Request("http://localhost/test", {
          method: "PUT",
          body: JSON.stringify({ sectionKey: "hero_banner", title: "Hello", imageUrl }),
        })
      );
    expect((await req("javascript:alert(1)")).status).toBe(400);
    expect((await req("http://example.com/a.jpg")).status).toBe(400);
    expect(db.landingContent.upsert).not.toHaveBeenCalled();
  });
});

describe("new trainer account needs shifts", () => {
  const post = (schedules?: unknown) => {
    const form = new FormData();
    for (const [k, v] of Object.entries({
      fullName: "Budi Coach", email: "b@x.id", password: "rahasia1", specialization: "Strength", hourlyRate: "100000",
    })) form.set(k, v);
    form.set("photo", new File(["x"], "a.jpg", { type: "image/jpeg" }));
    if (schedules !== undefined) form.set("schedules", typeof schedules === "string" ? schedules : JSON.stringify(schedules));
    return createTrainerAccount(new Request("http://localhost/test", { method: "POST", body: form }));
  };
  const shift = (startTime: string, endTime: string) => ({ dayOfWeek: 1, startTime, endTime });

  it("refuses a password shorter than the 8 characters members need", async () => {
    const form = new FormData();
    for (const [k, v] of Object.entries({
      fullName: "Budi Coach", email: "b@x.id", password: "rahasia", specialization: "Strength", hourlyRate: "100000",
    })) form.set(k, v);
    const res = await createTrainerAccount(new Request("http://localhost/test", { method: "POST", body: form }));
    expect(res.status).toBe(400);
    expect((await res.json()).issues[0].path).toBe("password");
  });

  it.each([
    ["missing", undefined],
    ["not JSON", "{oops"],
    ["empty", []],
    ["backwards", [shift("17:00", "08:00")]],
    ["overlapping", [shift("08:00", "12:00"), shift("11:00", "15:00")]],
  ])("rejects %s shifts before creating the login", async (_name, schedules) => {
    expect((await post(schedules)).status).toBe(400);
    expect(createUser).not.toHaveBeenCalled();
  });

  it("goes on to create the login when the shifts are valid", async () => {
    await post([shift("08:00", "12:00")]);
    expect(createUser).toHaveBeenCalled();
  });
});

describe("mark refunded", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  const req = (body: unknown) => new Request("http://localhost/test", { method: "POST", body: JSON.stringify(body) });

  beforeEach(() => {
    db.payment.findUnique.mockResolvedValue({ status: "REFUND_NEEDED", amount: 300000, rawPayload: { order_id: "TRB-1" } });
    db.payment.updateMany.mockResolvedValue({ count: 1 });
  });

  it("keeps who refunded, how much, when and the reference, next to the gateway payload", async () => {
    expect((await markRefunded(req({ note: " REF-123 transfer BCA " }), ctx(id))).status).toBe(200);
    const call = db.payment.updateMany.mock.calls[0][0];
    expect(call.where).toEqual({ id, status: "REFUND_NEEDED" });
    expect(call.data.status).toBe("REFUNDED");
    expect(call.data.rawPayload).toMatchObject({
      order_id: "TRB-1",
      refund: { amount: 300000, note: "REF-123 transfer BCA", refundedBy: "admin-1" },
    });
    expect(new Date(call.data.rawPayload.refund.refundedAt).getTime()).not.toBeNaN();
  });

  it("needs a note", async () => {
    expect((await markRefunded(req({ note: " " }), ctx(id))).status).toBe(400);
    expect(db.payment.updateMany).not.toHaveBeenCalled();
  });

  it("only moves a payment that is waiting for a refund", async () => {
    db.payment.findUnique.mockResolvedValue({ status: "REFUNDED", amount: 1, rawPayload: null });
    expect((await markRefunded(req({ note: "REF-1" }), ctx(id))).status).toBe(404);
    db.payment.findUnique.mockResolvedValue({ status: "REFUND_NEEDED", amount: 1, rawPayload: null });
    db.payment.updateMany.mockResolvedValue({ count: 0 });
    expect((await markRefunded(req({ note: "REF-1" }), ctx(id))).status).toBe(404);
  });
});

describe("plan price", () => {
  it("refuses a price with decimals, which Midtrans would round", async () => {
    const plan = { name: "Bulanan", price: 150000.5, durationDays: 30 };
    const post = (body: unknown) => createPlan(new Request("http://localhost/test", { method: "POST", body: JSON.stringify(body) }));
    expect((await post(plan)).status).toBe(400);
    expect((await patchPlan(jsonRequest({ price: 150000.5 }), ctx("p1"))).status).toBe(400);
    expect(db.membershipPlan.create).not.toHaveBeenCalled();
    expect(db.membershipPlan.update).not.toHaveBeenCalled();
  });
});

describe("admin plan popular flag", () => {
  it("does not let an inactive plan become the popular one", async () => {
    db.membershipPlan.findUnique.mockResolvedValue({ isActive: false });

    const res = await patchPlan(jsonRequest({ isPopular: true }), ctx("p1"));

    expect(res.status).toBe(400);
    expect(db.membershipPlan.updateMany).not.toHaveBeenCalled();
  });

  it("makes one active plan popular and clears the previous one in the same transaction", async () => {
    db.membershipPlan.findUnique.mockResolvedValue({ isActive: true });
    db.membershipPlan.updateMany.mockResolvedValue({ count: 1 });
    db.membershipPlan.update.mockResolvedValue({ id: "p1" });

    const res = await patchPlan(jsonRequest({ isPopular: true }), ctx("p1"));

    expect(res.status).toBe(200);
    expect(db.membershipPlan.updateMany).toHaveBeenCalledWith({
      where: { isPopular: true, NOT: { id: "p1" } },
      data: { isPopular: false },
    });
  });

  it("records which admin changed a price", async () => {
    await patchPlan(jsonRequest({ price: 1000 }), ctx("p1"));
    expect(db.adminAuditLog.create).toHaveBeenCalledWith({
      data: { adminId: "admin-1", action: "PLAN_UPDATE", targetId: "p1", details: { price: 1000 } },
    });
  });
});

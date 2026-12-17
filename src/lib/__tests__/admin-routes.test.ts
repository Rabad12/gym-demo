import { beforeEach, describe, expect, it, vi } from "vitest";

const db = {
  user: { findUnique: vi.fn(), update: vi.fn() },
  trainerProfile: { findUnique: vi.fn(), update: vi.fn() },
  trainerBooking: { count: vi.fn() },
  payment: { updateMany: vi.fn() },
  membershipPlan: { findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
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
const { POST: createTrainer } = await import("../../app/api/trainers/route");
const { PATCH: patchPlan } = await import("../../app/api/memberships/plans/[id]/route");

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
    expect(deleteUser).toHaveBeenCalledWith("u1");
    expect(db.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ email: "deleted-u1@deleted.invalid" }) })
    );
  });

  it("does not turn an admin account into a trainer", async () => {
    db.user.findUnique.mockResolvedValue({ role: "ADMIN" });

    const res = await createTrainer(
      new Request("http://localhost/test", {
        method: "POST",
        body: JSON.stringify({
          userId: "11111111-1111-4111-8111-111111111111",
          specialization: "Strength",
          hourlyRate: 100000,
        }),
      })
    );

    expect(res.status).toBe(400);
    expect(db.$transaction).not.toHaveBeenCalled();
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
  it("only moves a payment that is waiting for a refund", async () => {
    const req = () => new Request("http://localhost/test", { method: "POST" });
    db.payment.updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
    const id = "11111111-1111-4111-8111-111111111111";
    expect((await markRefunded(req(), ctx(id))).status).toBe(200);
    expect(db.payment.updateMany).toHaveBeenCalledWith({
      where: { id, status: "REFUND_NEEDED" },
      data: { status: "REFUNDED" },
    });
    expect((await markRefunded(req(), ctx(id))).status).toBe(404);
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
});

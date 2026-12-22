import { beforeEach, describe, expect, it, vi } from "vitest";

const db = {
  attendance: { updateMany: vi.fn(), findUnique: vi.fn() },
};

vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/auth", () => ({
  requireRole: vi.fn(async () => ({ id: "a1", role: "ADMIN" })),
  AuthError: class AuthError extends Error {},
}));

const { PATCH } = await import("../../app/api/attendances/[id]/checkout/route");

const ctx = { params: Promise.resolve({ id: "att-1" }) };
const FIRST_CHECKOUT = new Date("2026-12-17T09:00:00Z");
const checkOut = () => PATCH(new Request("http://localhost/test", { method: "PATCH" }), ctx);

beforeEach(() => {
  vi.clearAllMocks();
  db.attendance.updateMany.mockResolvedValue({ count: 1 });
  db.attendance.findUnique.mockResolvedValue({ id: "att-1", status: "GRANTED", checkOutTime: null });
});

describe("PATCH /api/attendances/[id]/checkout", () => {
  it("writes the check-out time only where none is set yet", async () => {
    await checkOut();

    expect(db.attendance.updateMany).toHaveBeenCalledWith({
      where: { id: "att-1", status: "GRANTED", checkOutTime: null },
      data: { checkOutTime: expect.any(Date) },
    });
  });

  it("keeps the first check-out time when a second click arrives", async () => {
    db.attendance.updateMany.mockResolvedValue({ count: 0 });
    db.attendance.findUnique.mockResolvedValue({ id: "att-1", status: "GRANTED", checkOutTime: FIRST_CHECKOUT });

    const res = await checkOut();

    expect(res.status).toBe(200);
    expect((await res.json()).attendance.checkOutTime).toBe(FIRST_CHECKOUT.toISOString());
  });

  it("refuses a check-in that was denied", async () => {
    db.attendance.updateMany.mockResolvedValue({ count: 0 });
    db.attendance.findUnique.mockResolvedValue({ id: "att-1", status: "DENIED", checkOutTime: null });

    expect((await checkOut()).status).toBe(400);
  });

  it("answers 404 for an unknown attendance", async () => {
    db.attendance.updateMany.mockResolvedValue({ count: 0 });
    db.attendance.findUnique.mockResolvedValue(null);

    expect((await checkOut()).status).toBe(404);
  });
});

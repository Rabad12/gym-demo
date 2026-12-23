import { beforeEach, describe, expect, it, vi } from "vitest";

const db = {
  membershipPlan: { create: vi.fn(), update: vi.fn(), findUnique: vi.fn(), updateMany: vi.fn() },
  adminAuditLog: { create: vi.fn() },
  $transaction: vi.fn((fn: (tx: unknown) => unknown) => fn(db)),
};

vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/auth", () => ({
  requireRole: vi.fn(async () => ({ id: "a1", role: "ADMIN" })),
  AuthError: class AuthError extends Error {},
}));

const { POST } = await import("../../app/api/memberships/plans/route");
const { PATCH } = await import("../../app/api/memberships/plans/[id]/route");

const createRequest = (price: number) =>
  new Request("http://localhost/test", {
    method: "POST",
    body: JSON.stringify({ name: "Bulanan", price, durationDays: 30 }),
  });
const patchRequest = (body: unknown) =>
  new Request("http://localhost/test", { method: "PATCH", body: JSON.stringify(body) });

beforeEach(() => {
  vi.clearAllMocks();
  db.membershipPlan.create.mockResolvedValue({ id: "p1" });
  db.membershipPlan.update.mockResolvedValue({ id: "p1" });
});

describe("membership plan price must be whole rupiah", () => {
  it("refuses a price with decimals when a plan is created", async () => {
    const res = await POST(createRequest(150000.5));

    expect(res.status).toBe(400);
    expect(db.membershipPlan.create).not.toHaveBeenCalled();
  });

  it("accepts a whole-rupiah price when a plan is created", async () => {
    const res = await POST(createRequest(150000));

    expect(res.status).toBe(201);
    expect(db.membershipPlan.create).toHaveBeenCalled();
  });

  it("refuses a price with decimals when a plan is edited", async () => {
    const res = await PATCH(patchRequest({ price: 1.5 }), { params: Promise.resolve({ id: "p1" }) });

    expect(res.status).toBe(400);
    expect(db.membershipPlan.update).not.toHaveBeenCalled();
  });
});

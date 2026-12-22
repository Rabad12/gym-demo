import { beforeEach, describe, expect, it, vi } from "vitest";

const db = {
  user: { update: vi.fn() },
  userMembership: { findFirst: vi.fn() },
  trainerBooking: { findFirst: vi.fn() },
  payment: { findFirst: vi.fn() },
};
const removeSupabaseLogin = vi.fn();

vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => ({ id: "member-1" }) }));
vi.mock("@/lib/account", () => ({ removeSupabaseLogin, deletedEmail: (id: string) => `deleted-${id}` }));

const { DELETE } = await import("@/app/api/auth/me/route");

beforeEach(() => {
  vi.clearAllMocks();
  db.userMembership.findFirst.mockResolvedValue(null);
  db.trainerBooking.findFirst.mockResolvedValue(null);
  db.payment.findFirst.mockResolvedValue(null);
});

describe("delete own account", () => {
  it.each([
    ["an active membership", () => db.userMembership.findFirst.mockResolvedValue({ id: "m" })],
    ["an upcoming session", () => db.trainerBooking.findFirst.mockResolvedValue({ id: "b" })],
    ["an open payment or cash request", () => db.payment.findFirst.mockResolvedValue({ id: "p", status: "UNPAID" })],
    ["a pending refund", () => db.payment.findFirst.mockResolvedValue({ id: "p", status: "REFUND_NEEDED" })],
  ])("is refused while the member still has %s", async (_, arrange) => {
    arrange();
    const res = await DELETE();
    expect(res.status).toBe(409);
    expect(removeSupabaseLogin).not.toHaveBeenCalled();
    expect(db.user.update).not.toHaveBeenCalled();
  });

  it("only counts what still matters: unexpired, unpaid, refund-needed, upcoming", async () => {
    await DELETE();
    expect(db.userMembership.findFirst.mock.calls[0][0].where).toMatchObject({ userId: "member-1", status: "ACTIVE" });
    expect(db.userMembership.findFirst.mock.calls[0][0].where.endDate.gt).toBeInstanceOf(Date);
    expect(db.payment.findFirst.mock.calls[0][0].where).toMatchObject({
      userId: "member-1",
      OR: [{ status: "UNPAID", expiresAt: { gt: expect.any(Date) } }, { status: "REFUND_NEEDED" }],
    });
    expect(JSON.stringify(db.trainerBooking.findFirst.mock.calls[0][0].where)).toContain("holdExpiresAt");
  });

  it("deletes the login, then soft-deletes the row, when nothing is open", async () => {
    const res = await DELETE();
    expect(res.status).toBe(200);
    expect(removeSupabaseLogin).toHaveBeenCalledWith("member-1");
    expect(db.user.update.mock.calls[0][0].data.email).toBe("deleted-member-1");
  });
});

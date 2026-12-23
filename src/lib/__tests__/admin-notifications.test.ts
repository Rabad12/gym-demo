import { beforeEach, describe, expect, it, vi } from "vitest";
import { formatRupiah } from "../utils";

const db = {
  payment: { findMany: vi.fn() },
  trainerBooking: { findMany: vi.fn() },
};
vi.mock("@/lib/prisma", () => ({ prisma: db }));

const { getAdminNotifications } = await import("../admin-notifications");

const now = new Date("2026-12-15T03:00:00Z");

const membershipPayment = (id: string, paidAt: string) => ({
  id,
  amount: 1000,
  paidAt: new Date(paidAt),
  user: { fullName: "Januar" },
  userMembership: { plan: { name: "Bulanan Reguler" } },
  trainerBooking: null,
});

beforeEach(() => {
  vi.clearAllMocks();
  db.payment.findMany.mockResolvedValue([]);
  db.trainerBooking.findMany.mockResolvedValue([]);
});

describe("getAdminNotifications", () => {
  it("lists a fresh membership payment as unseen", async () => {
    db.payment.findMany.mockResolvedValueOnce([membershipPayment("p1", "2026-12-15T02:23:37Z")]);
    const r = await getAdminNotifications(new Date("2026-12-15T02:00:00Z"), now);
    expect(r.unseen).toBe(1);
    expect(r.items[0]).toMatchObject({
      id: "pay:p1",
      kind: "PAYMENT",
      unseen: true,
      text: `Januar membayar Bulanan Reguler · ${formatRupiah(1000)}`,
    });
  });

  it("flags a payment that lands after the booking was cancelled as refund needed", async () => {
    db.payment.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([
      {
        id: "r1",
        amount: 1000,
        paidAt: new Date("2026-12-15T02:30:00Z"),
        updatedAt: new Date("2026-12-15T02:30:00Z"),
        user: { fullName: "Sukiman" },
        userMembership: null,
        trainerBooking: { sessionStart: new Date("2026-12-16T03:00:00Z"), trainer: { user: { fullName: "Rizky" } } },
      },
    ]);
    const r = await getAdminNotifications(new Date("2026-12-14T00:00:00Z"), now);
    expect(r.items[0]).toMatchObject({ id: "refund:r1", kind: "REFUND_NEEDED", unseen: true, at: "2026-12-15T02:30:00.000Z" });
    expect(r.items[0].text).toContain("perlu refund");
  });

  it("reports money that Midtrans took back", async () => {
    db.payment.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([]).mockResolvedValueOnce([
      { ...membershipPayment("c1", "2026-12-14T02:00:00Z"), status: "REFUNDED", updatedAt: new Date("2026-12-15T02:00:00Z") },
    ]);
    const r = await getAdminNotifications(null, now);
    expect(r.items[0]).toMatchObject({ id: "reversed:c1", kind: "REVERSED" });
    expect(r.items[0].text).toContain("dihentikan");
  });

  it("only counts the last 7 days for an admin who never opened it", async () => {
    await getAdminNotifications(null, now);
    const since = new Date(now.getTime() - 7 * 86_400_000);
    expect(db.payment.findMany.mock.calls[0][0].where.paidAt).toEqual({ gte: since });
    expect(JSON.stringify(db.payment.findMany.mock.calls[1][0].where)).toContain(since.toISOString());
  });

  it("sorts newest first, caps at 20, keeps seen items unbolded", async () => {
    db.payment.findMany.mockResolvedValueOnce(
      Array.from({ length: 25 }, (_, i) =>
        membershipPayment(`p${i}`, new Date(now.getTime() - (i + 1) * 3_600_000).toISOString())
      )
    );
    const r = await getAdminNotifications(new Date(now.getTime() - 2.5 * 3_600_000), now);
    expect(r.items).toHaveLength(20);
    expect(r.items[0].id).toBe("pay:p0");
    expect(r.unseen).toBe(2);
    expect(r.items[2].unseen).toBe(false);
  });
});

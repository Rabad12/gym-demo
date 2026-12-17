import { describe, expect, it, vi } from "vitest";
import { checkOpenOrders, recentlyPaidOrderIds } from "../payment-watch";

// Fake status lookup: orders not in the map answer null (a failed check).
const statuses = (map: Record<string, string | null>) =>
  vi.fn(async (orderId: string) => map[orderId] ?? null);

describe("checkOpenOrders", () => {
  it("reports the first paid order and stops asking about the rest", async () => {
    const fetchStatus = statuses({ "MEM-1": "UNPAID", "TRB-2": "PAID", "MEM-3": "PAID" });

    const result = await checkOpenOrders(["MEM-1", "TRB-2", "MEM-3"], fetchStatus);

    expect(result).toEqual({ paidOrderId: "TRB-2", open: [] });
    expect(fetchStatus).toHaveBeenCalledTimes(2);
  });

  it("keeps watching orders that are still unpaid or whose check failed", async () => {
    const fetchStatus = statuses({ "MEM-1": "UNPAID", "TRB-2": null });

    expect(await checkOpenOrders(["MEM-1", "TRB-2"], fetchStatus)).toEqual({
      paidOrderId: null,
      open: ["MEM-1", "TRB-2"],
    });
  });

  it("stops watching an order that expired, failed, or needs a refund", async () => {
    const fetchStatus = statuses({ "MEM-1": "EXPIRED", "MEM-2": "FAILED", "MEM-3": "REFUND_NEEDED" });

    expect(await checkOpenOrders(["MEM-1", "MEM-2", "MEM-3"], fetchStatus)).toEqual({
      paidOrderId: null,
      open: [],
    });
  });
});

describe("recentlyPaidOrderIds", () => {
  const now = new Date("2026-12-17T10:00:00Z");
  const minutesAgo = (m: number) => new Date(now.getTime() - m * 60_000);

  it("keeps membership and booking payments that turned PAID in the last 15 minutes", () => {
    const ids = recentlyPaidOrderIds(
      [
        { orderId: "MEM-1", status: "PAID", paidAt: minutesAgo(2) },
        { orderId: "TRB-2", status: "PAID", paidAt: minutesAgo(14) },
      ],
      now
    );

    expect(ids).toEqual(["MEM-1", "TRB-2"]);
  });

  it("drops payments paid long ago, still unpaid, or missing", () => {
    const ids = recentlyPaidOrderIds(
      [
        { orderId: "MEM-1", status: "PAID", paidAt: minutesAgo(16) },
        { orderId: "TRB-2", status: "UNPAID", paidAt: null },
        undefined,
      ],
      now
    );

    expect(ids).toEqual([]);
  });
});

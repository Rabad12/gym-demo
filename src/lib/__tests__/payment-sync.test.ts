import { beforeEach, describe, expect, it, vi } from "vitest";

const requireUser = vi.fn();
// handleApiError checks instanceof AuthError, so the mock needs the class too.
vi.mock("@/lib/auth", () => ({ requireUser, AuthError: class AuthError extends Error {} }));

const findUnique = vi.fn();
vi.mock("@/lib/prisma", () => ({ prisma: { payment: { findUnique } } }));

const processPaymentWebhook = vi.fn();
vi.mock("@/lib/payment/webhook", () => ({ processPaymentWebhook }));

const { POST } = await import("@/app/api/payments/sync/route");

const fetchMock = vi.fn();
vi.stubGlobal("fetch", fetchMock);

const sync = (body: unknown) =>
  POST(new Request("http://test", { method: "POST", body: JSON.stringify(body) }));
const midtransSays = (status: number, body: unknown) =>
  fetchMock.mockResolvedValue(new Response(JSON.stringify(body), { status }));

beforeEach(() => {
  vi.clearAllMocks();
  process.env.MIDTRANS_SERVER_KEY = "SB-Mid-server-TEST";
  process.env.MIDTRANS_IS_PRODUCTION = "false";
  requireUser.mockResolvedValue({ id: "user-1", role: "MEMBER" });
  findUnique.mockResolvedValue({ userId: "user-1" });
  processPaymentWebhook.mockResolvedValue({ handled: true, alreadyProcessed: false, paymentId: "p1", status: "PAID" });
});

describe("POST /api/payments/sync", () => {
  it("does not reveal or touch an order that belongs to someone else", async () => {
    findUnique.mockResolvedValue({ userId: "user-2" });
    const res = await sync({ orderId: "MEM-1-ABC" });

    expect(res.status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(processPaymentWebhook).not.toHaveBeenCalled();
  });

  it("answers the same 404 for an order that does not exist", async () => {
    findUnique.mockResolvedValue(null);
    const res = await sync({ orderId: "MEM-NOPE" });

    expect(res.status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("lets an admin sync an order of another member", async () => {
    requireUser.mockResolvedValue({ id: "admin-1", role: "ADMIN" });
    midtransSays(200, { order_id: "MEM-1-ABC", status_code: "201", transaction_status: "pending", gross_amount: "1000.00" });
    const res = await sync({ orderId: "MEM-1-ABC" });

    expect(res.status).toBe(200);
    expect(processPaymentWebhook).toHaveBeenCalledOnce();
  });

  it("applies the status Midtrans reports and returns only that status", async () => {
    midtransSays(200, {
      order_id: "MEM-1-ABC",
      status_code: "200",
      transaction_status: "settlement",
      transaction_id: "trx-1",
      payment_type: "gopay",
      gross_amount: "1000.00",
      settlement_time: "2026-12-16 13:53:02",
      signature_key: "secret-looking-value",
    });
    const res = await sync({ orderId: "MEM-1-ABC" });

    expect(await res.json()).toEqual({ status: "PAID" });
    expect(processPaymentWebhook.mock.calls[0][0]).toMatchObject({
      orderId: "MEM-1-ABC",
      mappedStatus: "PAID",
      grossAmount: 1000,
      paidAt: new Date("2026-12-16T06:53:02Z"),
    });
  });

  it("answers a cash order from our own record, because Midtrans does not know it", async () => {
    findUnique.mockResolvedValue({ userId: "user-1", paymentMethod: "CASH", status: "PAID" });
    const res = await sync({ orderId: "MEM-1-ABC" });

    expect(await res.json()).toEqual({ status: "PAID" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("404s when Midtrans does not know the order, and changes nothing", async () => {
    midtransSays(404, { status_code: "404", status_message: "Transaction doesn't exist." });
    const res = await sync({ orderId: "MEM-1-ABC" });

    expect(res.status).toBe(404);
    expect(processPaymentWebhook).not.toHaveBeenCalled();
  });

  it("rejects a malformed order id before touching the database", async () => {
    const res = await sync({ orderId: "../admin" });

    expect(res.status).toBe(400);
    expect(findUnique).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("answers final statuses from the database and rate-limits repeated gateway checks", async () => {
    findUnique.mockResolvedValue({ userId: "user-1", paymentMethod: "gopay", status: "PAID" });
    const done = await sync({ orderId: "MEM-DONE" });
    expect(await done.json()).toEqual({ status: "PAID" });
    expect(fetchMock).not.toHaveBeenCalled();

    findUnique.mockResolvedValue({ userId: "user-1", paymentMethod: "gopay", status: "UNPAID" });
    midtransSays(200, { order_id: "MEM-SPAM", status_code: "201", transaction_status: "pending" });
    for (let i = 0; i < 30; i++) {
      fetchMock.mockResolvedValueOnce(
        new Response(JSON.stringify({ order_id: "MEM-SPAM", status_code: "201", transaction_status: "pending" }), { status: 200 })
      );
      expect((await sync({ orderId: "MEM-SPAM" })).status).toBe(200);
    }
    expect((await sync({ orderId: "MEM-SPAM" })).status).toBe(429);
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

const processPaymentWebhook = vi.fn();
vi.mock("@/lib/payment/webhook", () => ({ processPaymentWebhook }));
const findUnique = vi.fn();
vi.mock("@/lib/prisma", () => ({ prisma: { payment: { findUnique } } }));

const { POST } = await import("@/app/api/webhooks/midtrans/route");

const fetchMock = vi.fn();
vi.stubGlobal("fetch", fetchMock);

const notify = (body: unknown) =>
  POST(new Request("http://test", { method: "POST", body: JSON.stringify(body) }));
const midtransSays = (status: number, body: unknown) =>
  fetchMock.mockResolvedValue(new Response(JSON.stringify(body), { status }));

beforeEach(() => {
  vi.clearAllMocks();
  process.env.MIDTRANS_SERVER_KEY = "SB-Mid-server-TEST";
  process.env.MIDTRANS_IS_PRODUCTION = "false";
  processPaymentWebhook.mockResolvedValue({ handled: true });
  findUnique.mockResolvedValue({ id: "pay-1" });
});

describe("Midtrans webhook trusts the status API, not the body", () => {
  it("ignores a forged settlement when Midtrans says pending", async () => {
    midtransSays(200, { order_id: "ORD-1", status_code: "201", transaction_status: "pending" });
    const res = await notify({ order_id: "ORD-1", transaction_status: "settlement" });

    expect(res.status).toBe(200);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.sandbox.midtrans.com/v2/ORD-1/status");
    expect(init.headers.Authorization).toBe(
      `Basic ${Buffer.from("SB-Mid-server-TEST:").toString("base64")}`
    );
    expect(processPaymentWebhook.mock.calls[0][0]).toMatchObject({ orderId: "ORD-1", mappedStatus: "UNPAID" });
  });

  it("marks PAID with the WIB settlement time Midtrans reports", async () => {
    midtransSays(200, {
      order_id: "ORD-1",
      status_code: "200",
      transaction_status: "settlement",
      transaction_id: "trx-9",
      payment_type: "gopay",
      settlement_time: "2026-12-15 09:17:31",
    });
    await notify({ order_id: "ORD-1" });

    expect(processPaymentWebhook.mock.calls[0][0]).toMatchObject({
      mappedStatus: "PAID",
      gatewayTransactionId: "trx-9",
      paymentMethod: "gopay",
      paidAt: new Date("2026-12-15T02:17:31Z"),
    });
  });

  it("does not ask Midtrans about an order we never created", async () => {
    findUnique.mockResolvedValueOnce(null);
    const res = await notify({ order_id: "ORD-NOT-OURS" });

    expect(res.status).toBe(200);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(processPaymentWebhook).not.toHaveBeenCalled();
  });

  it("rejects an order Midtrans does not know", async () => {
    midtransSays(404, { status_code: "404", status_message: "Transaction doesn't exist." });
    const res = await notify({ order_id: "ORD-FAKE", transaction_status: "settlement" });

    expect(res.status).toBe(404);
    expect(processPaymentWebhook).not.toHaveBeenCalled();
  });

  it.each([
    ["refund", "REFUNDED"],
    ["chargeback", "REFUNDED"],
    ["partial_refund", "PAID"],
    ["partial_chargeback", "PAID"],
  ])("still asks Midtrans about a paid order, and reports a %s", async (transaction_status, mappedStatus) => {
    findUnique.mockResolvedValueOnce({ id: "pay-1", status: "PAID" });
    midtransSays(200, { order_id: `ORD-${transaction_status}`, status_code: "200", transaction_status });
    await notify({ order_id: `ORD-${transaction_status}` });
    expect(processPaymentWebhook.mock.calls[0][0]).toMatchObject({ mappedStatus, reversed: true });
  });

  it("skips Midtrans for already-final orders and rate-limits repeated hits", async () => {
    findUnique.mockResolvedValueOnce({ id: "pay-done", status: "REFUNDED" });
    const done = await notify({ order_id: "ORD-DONE" });
    expect(await done.json()).toMatchObject({ alreadyProcessed: true, status: "REFUNDED" });
    expect(fetchMock).not.toHaveBeenCalled();

    findUnique.mockResolvedValue({ id: "pay-spam", status: "UNPAID" });
    for (let i = 0; i < 10; i++) {
      fetchMock.mockResolvedValueOnce(
        new Response(JSON.stringify({ order_id: "ORD-SPAM", status_code: "201", transaction_status: "pending" }), { status: 200 })
      );
      expect((await notify({ order_id: "ORD-SPAM" })).status).toBe(200);
    }
    expect((await notify({ order_id: "ORD-SPAM" })).status).toBe(429);
  });
});

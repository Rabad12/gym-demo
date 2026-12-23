"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { PaySuccessDialog } from "@/components/ui/PaySuccessDialog";
import { checkOpenOrders } from "@/lib/payment-watch";

const CHECK_EVERY_MS = 10_000;
// As long as a payment page stays open (PAYMENT_WINDOW_MINUTES); the webhook covers anything later.
const WATCH_FOR_MS = 15 * 60_000;
const SHOW_FOR_MS = 6_000;

// Asks the server for one order's status. The server asks Midtrans, so this does not
// depend on the webhook having arrived.
async function fetchStatus(orderId: string): Promise<string | null> {
  const res = await fetch("/api/payments/sync", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ orderId }),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { status?: string };
  return data.status ?? null;
}

// Remembers that a payment's notice was already shown in this tab, so a refresh does not repeat it.
const seenKey = (orderId: string) => `pay-notified:${orderId}`;

// Watches the member's open orders while the page is open, and shows a success notice
// the moment one of them is paid. Payments that turned PAID just before this page loaded
// (paid on Midtrans, then came back) are checked right away and get the notice too.
export function PaymentWatcher({
  orderIds,
  recentPaidOrderIds,
  nextExpiryMs,
}: {
  orderIds: string[];
  recentPaidOrderIds: string[];
  /** Time until the first open order runs out; null when nothing is open. */
  nextExpiryMs: number | null;
}) {
  const router = useRouter();
  const [paidOrderId, setPaidOrderId] = useState<string | null>(null);
  const key = orderIds.join(",");
  const recentKey = recentPaidOrderIds.join(",");

  useEffect(() => {
    const fresh = recentKey.split(",").filter((id) => id && !sessionStorage.getItem(seenKey(id)));
    let open = [...fresh, ...key.split(",").filter(Boolean)];
    if (open.length === 0) return;

    const deadline = Date.now() + WATCH_FOR_MS;
    let busy = false;
    // The server already knows these are PAID. Midtrans may not have the order at all
    // (simulated payments), so do not ask it about them.
    const statusOf = (id: string) => (fresh.includes(id) ? Promise.resolve("PAID") : fetchStatus(id));
    const stop = () => window.clearInterval(timer);
    const check = async () => {
      if (busy || document.hidden) return;
      if (Date.now() > deadline) return stop();
      busy = true;
      try {
        const result = await checkOpenOrders(open, statusOf);
        open = result.open;
        if (result.paidOrderId) {
          stop();
          // One notice covers every payment that turned PAID just before this page loaded.
          for (const id of [...fresh, result.paidOrderId]) sessionStorage.setItem(seenKey(id), "1");
          setPaidOrderId(result.paidOrderId);
          router.refresh();
        } else if (open.length === 0) {
          stop();
        }
      } finally {
        busy = false;
      }
    };
    const timer = window.setInterval(check, CHECK_EVERY_MS);
    if (fresh.length > 0) void check();

    return stop;
  }, [key, recentKey, router]);

  // Loading the dashboard cancels orders whose time is up, so reload once it is.
  useEffect(() => {
    if (nextExpiryMs === null) return;
    const timer = window.setTimeout(() => router.refresh(), nextExpiryMs + 1_000);
    return () => window.clearTimeout(timer);
  }, [nextExpiryMs, router]);

  useEffect(() => {
    if (!paidOrderId) return;
    const timer = window.setTimeout(() => setPaidOrderId(null), SHOW_FOR_MS);
    return () => window.clearTimeout(timer);
  }, [paidOrderId]);

  if (!paidOrderId) return null;

  return (
    <PaySuccessDialog
      title="Pembayaran berhasil"
      body="Membership atau sesi kamu sudah diperbarui."
      onClose={() => setPaidOrderId(null)}
    />
  );
}

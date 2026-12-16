"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/primitives";

const MESSAGES: Record<string, string> = {
  PAID: "Pembayaran lunas.",
  UNPAID: "Belum dibayar.",
  EXPIRED: "Pembayaran kedaluwarsa. Buat pembayaran ulang.",
  FAILED: "Pembayaran gagal. Buat pembayaran ulang.",
  REFUND_NEEDED: "Pembayaran masuk tapi tidak bisa diproses. Hubungi admin untuk refund.",
};

// Asks the server to check this order with Midtrans, for when the notification has not arrived.
export function CheckPaymentButton({ orderId }: { orderId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState<string | null>(null);

  async function check() {
    setBusy(true);
    setText(null);
    try {
      const res = await fetch("/api/payments/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId }),
      });
      const data = (await res.json()) as { status?: string; error?: string };
      if (!res.ok || !data.status) throw new Error(data.error ?? "Gagal mengecek status.");
      setText(MESSAGES[data.status] ?? `Status: ${data.status}`);
      router.refresh();
    } catch (err) {
      setText(err instanceof Error ? err.message : "Gagal mengecek status.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="outline" disabled={busy} onClick={() => void check()}>
        {busy ? "Mengecek..." : "Cek Status Bayar"}
      </Button>
      {text && (
        <span role="status" className="text-xs text-slate-600">
          {text}
        </span>
      )}
    </div>
  );
}

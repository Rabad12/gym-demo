"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Card } from "@/components/ui/primitives";
import { formatJakartaTime } from "@/lib/timezone";
import { formatRupiah } from "@/lib/utils";

interface CashRequest {
  paymentId: string;
  memberName: string;
  planName: string;
  amount: number;
  requestedAt: string;
  expiresAt: string;
}

export function CashPaymentsPanel({ requests }: { requests: CashRequest[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function act(r: CashRequest, action: "confirm" | "cancel") {
    const question =
      action === "confirm"
        ? `Uang tunai ${formatRupiah(r.amount)} dari ${r.memberName} sudah diterima? Membership langsung aktif.`
        : `Tolak permintaan tunai ${r.memberName}? Pesanan membership-nya dibatalkan.`;
    if (!window.confirm(question)) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/cash-payments/${r.paymentId}/${action}`, { method: "POST" });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "Gagal menyimpan.");
      }
    } catch (err) {
      setError(`${r.memberName}: ${err instanceof Error ? err.message : "Gagal menyimpan."}`);
    } finally {
      setBusy(false);
      // Also after a refusal: the request is usually gone, so the list must catch up.
      router.refresh();
    }
  }

  if (requests.length === 0 && !error) return null;

  return (
    <Card className="space-y-3 border-amber-200">
      <h2 className="text-lg font-bold text-slate-900">Menunggu pembayaran tunai ({requests.length})</h2>
      <p className="text-sm text-slate-600">Klik &ldquo;Terima tunai&rdquo; hanya setelah uangnya kamu pegang.</p>
      {error && (
        <p role="alert" className="text-sm text-rose-700">
          {error}
        </p>
      )}
      <ul className="divide-y divide-slate-200 text-sm">
        {requests.map((r) => (
          <li key={r.paymentId} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div>
              <p className="font-semibold text-slate-900">{r.memberName}</p>
              <p className="text-slate-600">
                {r.planName} · <span className="font-semibold text-slate-900">{formatRupiah(r.amount)}</span>
              </p>
              <p className="text-xs text-slate-500">
                Diminta {formatJakartaTime(r.requestedAt)} · Berlaku sampai {formatJakartaTime(r.expiresAt)} WIB
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button disabled={busy} onClick={() => void act(r, "confirm")}>
                Terima tunai
              </Button>
              <Button variant="outline" disabled={busy} onClick={() => void act(r, "cancel")}>
                Tolak
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

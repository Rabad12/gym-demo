"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { PaySuccessDialog } from "@/components/ui/PaySuccessDialog";
import { Button, Card } from "@/components/ui/primitives";
import { formatJakartaTime } from "@/lib/timezone";
import { formatRupiah } from "@/lib/utils";

interface CashRequest {
  paymentId: string;
  code: string;
  memberName: string;
  planName: string;
  amount: number;
  requestedAt: string;
  expiresAt: string;
}

const NOTICE_MS = 6_000;

export function CashPaymentsPanel({ requests, showEmpty = false }: { requests: CashRequest[]; showEmpty?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [accepted, setAccepted] = useState<{ memberName: string; planName: string } | null>(null);

  useEffect(() => {
    if (!accepted) return;
    const timer = window.setTimeout(() => setAccepted(null), NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [accepted]);

  async function act(r: CashRequest, action: "confirm" | "cancel") {
    const question =
      action === "confirm"
        ? `Uang tunai ${formatRupiah(r.amount)} dari ${r.memberName} (kode ${r.code}) sudah diterima? Membership langsung aktif.`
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
      if (action === "confirm") setAccepted({ memberName: r.memberName, planName: r.planName });
    } catch (err) {
      setError(`${r.memberName}: ${err instanceof Error ? err.message : "Gagal menyimpan."}`);
    } finally {
      setBusy(false);
      // Also after a refusal: the request is usually gone, so the list must catch up.
      router.refresh();
    }
  }

  // Kept outside the early returns below, so the notice survives when the list empties after a confirm.
  const notice = accepted ? (
    <PaySuccessDialog
      title="Tunai diterima"
      body={`${accepted.memberName} sudah aktif dengan ${accepted.planName}.`}
      onClose={() => setAccepted(null)}
    />
  ) : null;

  if (requests.length === 0 && !error) {
    if (!showEmpty) return notice;
    return (
      <>
        {notice}
        <Card className="space-y-2 border-amber-200">
          <h2 className="text-lg font-bold text-slate-900">Menunggu pembayaran tunai (0)</h2>
          <p className="text-sm text-slate-600">Tidak ada permintaan tunai yang menunggu sekarang.</p>
        </Card>
      </>
    );
  }

  return (
    <>
      {notice}
      <Card className="space-y-3 border-amber-200">
        <h2 className="text-lg font-bold text-slate-900">Menunggu pembayaran tunai ({requests.length})</h2>
        <p className="text-sm text-slate-600">Klik &ldquo;Terima tunai&rdquo; hanya setelah uangnya kamu pegang dan kodenya sama dengan di layar member.</p>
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
                <p className="text-slate-900">
                  Kode: <span className="font-bold tracking-wider">{r.code}</span>
                </p>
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
    </>
  );
}

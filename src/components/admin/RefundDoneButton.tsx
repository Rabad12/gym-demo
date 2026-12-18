"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/primitives";

export function RefundDoneButton({ paymentId, label }: { paymentId: string; label: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function markDone() {
    const note = window.prompt(
      `Uang ${label} sudah dikembalikan? Tulis catatan refund (misalnya nomor referensi transfer atau ID refund Midtrans). Member akan melihat status "Sudah direfund".`
    );
    if (note === null) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/refunds/${paymentId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string; issues?: { message: string }[] };
        throw new Error(data.issues?.[0]?.message ?? data.error ?? "Gagal menyimpan.");
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="flex flex-wrap items-center gap-2">
      <Button variant="outline" disabled={busy} onClick={() => void markDone()}>
        Sudah direfund
      </Button>
      {error && (
        <span role="alert" className="text-rose-700">
          {error}
        </span>
      )}
    </span>
  );
}

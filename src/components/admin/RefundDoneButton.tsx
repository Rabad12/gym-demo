"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/primitives";

export function RefundDoneButton({ paymentId, label }: { paymentId: string; label: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function markDone() {
    if (!window.confirm(`Uang ${label} sudah dikembalikan? Member akan melihat status "Sudah direfund".`)) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/refunds/${paymentId}`, { method: "POST" });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "Gagal menyimpan.");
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

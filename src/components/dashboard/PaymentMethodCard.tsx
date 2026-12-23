"use client";

import { useEffect, useId, useRef } from "react";
import { CreditCard } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { CASH_REQUEST_MINUTES, PAYMENT_WINDOW_MINUTES } from "@/lib/env";
import { payWithSnap, type SnapOutcome } from "@/lib/payment/snap";
import { formatRupiah } from "@/lib/utils";

/** Shown before any order exists, so choosing cash never collides with an open online payment. */
export function PaymentMethodCard({
  item,
  detail,
  price,
  busy,
  onOnline,
  onCash,
  embedToken,
  onEmbedOutcome,
  onCloseEmbed,
}: {
  item: string;
  detail: string;
  price: number;
  busy: boolean;
  onOnline: () => void;
  onCash?: () => void;
  embedToken?: string | null;
  onEmbedOutcome?: (outcome: SnapOutcome) => void;
  onCloseEmbed?: () => void;
}) {
  const embedId = `midtrans-snap-${useId().replaceAll(":", "")}`;
  const outcomeRef = useRef(onEmbedOutcome);
  useEffect(() => {
    outcomeRef.current = onEmbedOutcome;
  }, [onEmbedOutcome]);

  useEffect(() => {
    if (!embedToken) return;
    const container = document.getElementById(embedId);
    if (!container) return;
    // Skip duplicate embed calls (e.g. React StrictMode) so Midtrans does not reload or jump scroll.
    if (container.dataset.snapToken === embedToken && container.children.length > 0) return;
    container.innerHTML = "";
    container.dataset.snapToken = embedToken;
    payWithSnap(embedToken, (outcome) => outcomeRef.current?.(outcome), embedId);
    // Scroll to the payment panel only. Scrolling the whole card jumped back up to its header.
    const showPanel = () => container.scrollIntoView({ behavior: "smooth", block: "start" });
    showPanel();
    // Once its form loads, snap.js restyles the iframe and then calls window.scroll(0, 0). This runs right after that.
    // Not disconnected on cleanup: StrictMode's second run returns early above and would leave no observer.
    new MutationObserver((_, observer) => {
      observer.disconnect();
      // Already at the panel, scrollIntoView does nothing and the smooth scroll to the top goes on. Moving 1px stops it.
      window.scrollBy({ top: -1, behavior: "instant" });
      showPanel();
    }).observe(container, { attributes: true, attributeFilter: ["style"], subtree: true });
  }, [embedToken, embedId]);

  return (
    <div
      className="divide-y divide-slate-200 rounded-xl border border-slate-300 bg-white px-4 text-sm text-slate-700"
    >
      <div className="py-4">
        <h3 className="font-bold text-slate-900">1. Pesanan</h3>
        <div className="mt-1 flex flex-wrap justify-between gap-2">
          <span>
            {item} <span className="text-slate-500">· {detail}</span>
          </span>
          <span className="font-bold tabular-nums text-slate-900">{formatRupiah(price)}</span>
        </div>
      </div>
      <div className="py-4">
        <h3 className="font-bold text-slate-900">2. Waktu bayar</h3>
        <p className="mt-1">Selesaikan dalam {PAYMENT_WINDOW_MINUTES} menit setelah memilih cara bayar.</p>
      </div>
      <div className="space-y-3 py-4">
        <h3 className="flex items-center gap-2 font-bold text-slate-900">
          <CreditCard className="h-4 w-4" aria-hidden="true" />
          3. Pilih Pembayaran
        </h3>
        {embedToken ? (
          <div className="space-y-3">
            <div
              id={embedId}
              className="w-full min-h-[520px] scroll-mt-24 overflow-hidden rounded-lg border border-slate-200 [&>iframe]:w-full [&>iframe]:min-h-[520px] [&>iframe]:border-0"
            />
            {onCloseEmbed && (
              <Button variant="outline" className="w-full" onClick={onCloseEmbed}>
                Tutup panel pembayaran
              </Button>
            )}
          </div>
        ) : (
          <>
            <Button className="w-full" disabled={busy} onClick={onOnline}>
              {busy ? "Memproses..." : "Bayar Online"}
            </Button>
            {onCash && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3">
                <div>
                  <p className="font-semibold text-slate-800">Tunai di tempat</p>
                  <p className="text-slate-600">
                    Ajukan saat kamu sudah di meja gym. Berlaku {CASH_REQUEST_MINUTES} menit.
                  </p>
                </div>
                <Button variant="outline" disabled={busy} onClick={onCash}>
                  Ajukan tunai
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

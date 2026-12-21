import { CreditCard } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { CASH_REQUEST_MINUTES, PAYMENT_WINDOW_MINUTES } from "@/lib/env";
import { formatRupiah } from "@/lib/utils";

// Information only: the method itself is picked in Midtrans' popup.
const ONLINE_METHODS = [
  { label: "E-Wallet", methods: "GoPay, ShopeePay, serta OVO, DANA, dan LinkAja lewat QRIS" },
  { label: "Virtual Account", methods: "BCA, BNI, BRI, Mandiri, Permata" },
  { label: "Convenience Store", methods: "Alfamart, Indomaret" },
];

/** Shown before any order exists, so choosing cash never collides with an open online payment. */
export function PaymentMethodCard({
  item,
  detail,
  price,
  busy,
  onOnline,
  onCash,
}: {
  item: string;
  detail: string;
  price: number;
  busy: boolean;
  onOnline: () => void;
  onCash?: () => void;
}) {
  return (
    <div className="divide-y divide-slate-200 rounded-xl border border-slate-300 bg-white px-4 text-sm text-slate-700">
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
        <Button className="w-full" disabled={busy} onClick={onOnline}>
          {busy ? "Memproses..." : "Bayar Online"}
        </Button>
        <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 px-3">
          {ONLINE_METHODS.map((m) => (
            <details key={m.label}>
              <summary className="cursor-pointer py-3 font-semibold text-slate-800">{m.label}</summary>
              <p className="pb-3 text-slate-600">{m.methods}. Pilih metodenya setelah menekan Bayar Online.</p>
            </details>
          ))}
        </div>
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
      </div>
    </div>
  );
}

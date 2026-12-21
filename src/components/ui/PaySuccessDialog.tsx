import { Check } from "lucide-react";
import { Button, Card } from "@/components/ui/primitives";

/** The "Pembayaran berhasil" notice. Members and admins see the same look. */
export function PaySuccessDialog({ title, body, onClose }: { title: string; body: string; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm">
      <Card
        role="dialog"
        aria-modal="true"
        aria-labelledby="pay-success-title"
        className="flex min-h-[440px] w-full max-w-xs flex-col items-center justify-center gap-6 rounded-xl p-8 text-center"
      >
        <span className="flex h-28 w-28 items-center justify-center rounded-full bg-emerald-600 text-slate-900 animate-pay-spin-in">
          <Check className="h-14 w-14" strokeWidth={3} aria-hidden="true" />
        </span>
        <div>
          <p id="pay-success-title" className="text-2xl font-extrabold text-slate-900">
            {title}
          </p>
          <p className="mt-2 text-sm text-slate-600">{body}</p>
        </div>
        <Button autoFocus onClick={onClose} className="w-full">
          Oke
        </Button>
      </Card>
    </div>
  );
}

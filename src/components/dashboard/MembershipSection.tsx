"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, Card } from "@/components/ui/primitives";
import { CheckPaymentButton } from "@/components/dashboard/CheckPaymentButton";
import { formatJakartaDateTime } from "@/lib/timezone";
import { formatRupiah } from "@/lib/utils";

export interface PlanItem {
  id: string;
  name: string;
  description: string | null;
  price: number;
  durationDays: number;
}

export interface MembershipItem {
  id: string;
  planName: string;
  status: string;
  snapshotPrice: number;
  startDate: string | null;
  endDate: string | null;
  latestPayment: {
    id: string;
    orderId: string;
    status: string;
    amount: number;
  } | null;
}

export function MembershipSection({
  plans,
  memberships,
  preselectedPlanId,
}: {
  plans: PlanItem[];
  memberships: MembershipItem[];
  preselectedPlanId?: string;
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "info" | "error";
    text: string;
    orderId?: string;
    gateway?: string;
    redirectUrl?: string | null;
  } | null>(null);

  async function handleCheckout(planId: string) {
    setBusyId(planId);
    setFeedback(null);
    try {
      const res = await fetch("/api/memberships/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "Gagal membuat transaksi membership.");
      }

      if (data.checkout?.redirectUrl) {
        window.location.assign(data.checkout.redirectUrl); // same tab: popups after an await are blocked on mobile
      }

      setFeedback({
        type: "info",
        text: `Transaksi ${data.payment.orderId} berhasil dibuat (${formatRupiah(data.payment.amount)}).`,
        orderId: data.payment.orderId,
        gateway: data.checkout?.gateway,
        redirectUrl: data.checkout?.redirectUrl,
      });
      router.refresh();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Terjadi kesalahan.",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleRetry(membershipId: string) {
    setBusyId(membershipId);
    setFeedback(null);
    try {
      const res = await fetch("/api/payments/retry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          referenceType: "MEMBERSHIP",
          referenceId: membershipId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "Gagal membuat pembayaran ulang.");
      }
      if (data.checkout?.redirectUrl) {
        window.location.assign(data.checkout.redirectUrl); // same tab: popups after an await are blocked on mobile
      }
      setFeedback({
        type: "info",
        text: `Pembayaran ulang ${data.payment.orderId} siap diselesaikan.`,
        orderId: data.payment.orderId,
        gateway: data.checkout?.gateway,
      });
      router.refresh();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Terjadi kesalahan.",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleSimulatePaid(orderId: string) {
    setBusyId(orderId);
    try {
      const res = await fetch("/api/dev/simulate-payment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, status: "PAID" }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "Simulasi pembayaran gagal.");
      }
      setFeedback({
        type: "info",
        text: "Pembayaran disimulasikan LUNAS. Membership Anda kini aktif!",
      });
      router.refresh();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Terjadi kesalahan.",
      });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={
            feedback.type === "error"
              ? "rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
              : "rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 flex flex-wrap items-center justify-between gap-3"
          }
        >
          <span>{feedback.text}</span>
          {feedback.orderId && feedback.gateway === "mock" && (
            <Button
              variant="secondary"
              disabled={busyId === feedback.orderId}
              onClick={() => void handleSimulatePaid(feedback.orderId!)}
            >
              Simulasi Bayar Lunas (Dev)
            </Button>
          )}
        </div>
      )}

      <Card>
        <h2 className="text-lg font-bold text-slate-900">
          Beli atau Perpanjang Membership
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Perpanjangan saat paket masih aktif otomatis menambah masa berlaku dari tanggal berakhir sebelumnya.
        </p>

        <div className="mt-5 grid gap-4 sm:grid-cols-3">
          {plans.map((plan) => (
            <div
              key={plan.id}
              className={`rounded-xl border p-4 flex flex-col justify-between ${
                preselectedPlanId === plan.id
                  ? "border-emerald-600 bg-emerald-50/40"
                  : "border-slate-200 bg-slate-50/50"
              }`}
            >
              <div>
                <h3 className="font-bold text-slate-900">{plan.name}</h3>
                <p className="mt-1 text-xl font-extrabold text-slate-900">
                  {formatRupiah(plan.price)}
                </p>
                <p className="text-xs text-slate-500">{plan.durationDays} hari</p>
                {plan.description && (
                  <p className="mt-2 text-xs text-slate-600">{plan.description}</p>
                )}
              </div>
              <Button
                className="mt-4 w-full"
                disabled={busyId === plan.id}
                onClick={() => void handleCheckout(plan.id)}
              >
                {busyId === plan.id ? "Memproses..." : "Bayar Paket"}
              </Button>
            </div>
          ))}
        </div>
      </Card>

      {memberships.length > 0 && (
        <Card>
          <h2 className="text-lg font-bold text-slate-900">
            Riwayat Langganan Anda
          </h2>
          <div className="mt-4 space-y-3">
            {memberships.map((m) => (
              <div
                key={m.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-900">{m.planName}</span>
                    <Badge
                      tone={
                        m.status === "ACTIVE"
                          ? "emerald"
                          : m.status === "PENDING"
                            ? "amber"
                            : "slate"
                      }
                    >
                      {m.status}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {m.startDate && m.endDate
                      ? `${formatJakartaDateTime(m.startDate)} — ${formatJakartaDateTime(m.endDate)}`
                      : `Nominal: ${formatRupiah(m.snapshotPrice)}`}
                  </p>
                </div>

                {m.status === "PENDING" && (
                  <div className="flex flex-wrap gap-2">
                    {m.latestPayment?.status === "UNPAID" &&
                      process.env.NODE_ENV !== "production" && (
                        <Button
                          variant="secondary"
                          disabled={busyId === m.latestPayment.orderId}
                          onClick={() =>
                            void handleSimulatePaid(m.latestPayment!.orderId)
                          }
                        >
                          Simulasi Lunas
                        </Button>
                      )}
                    {m.latestPayment?.status === "UNPAID" && (
                      <CheckPaymentButton orderId={m.latestPayment.orderId} />
                    )}
                    <Button
                      variant="outline"
                      disabled={busyId === m.id}
                      onClick={() => void handleRetry(m.id)}
                    >
                      Bayar Ulang
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Calendar, Clock, X } from "lucide-react";
import { Badge, Button, Card, Input, Label } from "@/components/ui/primitives";
import { isRefundableCancel, lastBookableDate } from "@/lib/booking";
import { BOOKING_MAX_DAYS, BOOKING_MIN_LEAD_HOURS, CANCEL_REFUND_HOURS, PAYMENT_SIMULATION } from "@/lib/env";
import { CheckPaymentButton } from "@/components/dashboard/CheckPaymentButton";
import { PaymentMethodCard } from "@/components/dashboard/PaymentMethodCard";
import { canEmbedSnap, openPayment, snapOutcomeMessage, snapTokenForCheckout } from "@/lib/payment/snap";
import { formatJakartaDateTime, getTodayJakartaDateStr } from "@/lib/timezone";
import { formatRupiah } from "@/lib/utils";

export interface TrainerOption {
  id: string;
  fullName: string;
  specialization: string;
  hourlyRate: number;
  photoUrl: string | null;
}

export interface BookingItem {
  id: string;
  trainerName: string;
  sessionStart: string;
  sessionEnd: string;
  status: string;
  holdExpiresAt: string | null;
  snapshotHourlyRate: number;
  latestOrderId: string | null;
  hasStarted: boolean;
  cancelReason: string | null;
  refund: "PROCESSING" | "DONE" | null;
}

const STATUS_LABEL: Record<string, string> = {
  PENDING_PAYMENT: "Menunggu pembayaran",
  CONFIRMED: "Terjadwal",
  COMPLETED: "Selesai",
  CANCELLED: "Dibatalkan",
};

interface SlotOption {
  startIso: string;
  endIso: string;
  label: string;
}

export function TrainerBookingSection({
  trainers,
  bookings,
  preselectedTrainerId,
  hasMembership,
  page,
  pageCount,
}: {
  trainers: TrainerOption[];
  bookings: BookingItem[];
  preselectedTrainerId?: string;
  hasMembership: boolean;
  page: number;
  pageCount: number;
}) {
  const router = useRouter();
  const [trainerId, setTrainerId] = useState<string>(
    preselectedTrainerId || trainers[0]?.id || ""
  );
  const [dateStr, setDateStr] = useState<string>(getTodayJakartaDateStr());
  const [slots, setSlots] = useState<SlotOption[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<SlotOption | null>(null);
  const [notes, setNotes] = useState<string>("");
  const [embedToken, setEmbedToken] = useState<string | null>(null);
  const [loadedKey, setLoadedKey] = useState<string>("");
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{
    type: "info" | "error";
    text: string;
    orderId?: string;
    gateway?: string;
  } | null>(null);

  const requestKey = trainerId && dateStr ? `${trainerId}:${dateStr}` : "";
  const loadingSlots = Boolean(requestKey && loadedKey !== requestKey);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const initialsOf = (name: string) =>
    name.split(" ").slice(0, 2).map((w) => w[0]).join("").toUpperCase();

  // Link dari landing (/dashboard?trainer=...) langsung membuka popup booking.
  useEffect(() => {
    if (preselectedTrainerId && hasMembership) dialogRef.current?.showModal();
  }, [preselectedTrainerId, hasMembership]);

  function openBooking(id: string) {
    setTrainerId(id);
    setSelectedSlot(null);
    setEmbedToken(null);
    dialogRef.current?.showModal();
  }

  useEffect(() => {
    if (!trainerId || !dateStr) return;
    let active = true;
    const key = `${trainerId}:${dateStr}`;

    fetch(`/api/trainers/${trainerId}/slots?date=${dateStr}`)
      .then((res) => res.json())
      .then((data: { slots?: SlotOption[] }) => {
        if (active) {
          setSlots(data.slots ?? []);
          setLoadedKey(key);
        }
      })
      .catch(() => {
        if (active) {
          setSlots([]);
          setLoadedKey(key);
        }
      });

    return () => {
      active = false;
    };
  }, [trainerId, dateStr]);

  async function handleBook() {
    if (!selectedSlot || !trainerId) return;

    setSubmitting(true);
    setFeedback(null);

    try {
      const res = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          trainerId,
          sessionStart: selectedSlot.startIso,
          sessionEnd: selectedSlot.endIso,
          notes: notes.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "Gagal memesan sesi trainer.");
      }

      setNotes("");
      const token = snapTokenForCheckout(data.checkout);
      if (token && canEmbedSnap()) {
        // Keep the dialog open and defer refresh until Midtrans calls back.
        setEmbedToken(token);
      } else {
        setFeedback({
          type: "info",
          text: `Slot dikunci selama 15 menit (${data.payment.orderId}). Selesaikan pembayaran untuk konfirmasi.`,
          orderId: data.payment.orderId,
          gateway: data.checkout?.gateway,
        });
        setSelectedSlot(null);
        setEmbedToken(null);
        dialogRef.current?.close(); // before Snap popup opens: an open dialog would cover it
        openPayment(data.checkout, (outcome) => {
          setFeedback({ type: outcome === "error" ? "error" : "info", text: snapOutcomeMessage(outcome) });
          if (outcome === "success" || outcome === "pending") router.refresh();
        });
        router.refresh();
      }
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Gagal melakukan booking.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleContinuePayment(bookingId: string) {
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/payments/retry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ referenceType: "TRAINER_BOOKING", referenceId: bookingId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Gagal membuka pembayaran.");
      openPayment(data.checkout, (outcome) => {
        setFeedback({ type: outcome === "error" ? "error" : "info", text: snapOutcomeMessage(outcome) });
        router.refresh();
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Gagal membuka pembayaran.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSimulatePaid(orderId: string) {
    setSubmitting(true);
    try {
      const res = await fetch("/api/dev/simulate-payment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, status: "PAID" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Simulasi gagal.");
      setFeedback({
        type: "info",
        text: "Booking trainer berhasil dikonfirmasi!",
      });
      router.refresh();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Error simulasi.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancelBooking(booking: BookingItem) {
    const paid = booking.status === "CONFIRMED";
    if (
      paid &&
      !window.confirm(
        isRefundableCancel(new Date(booking.sessionStart))
          ? `Batalkan sesi dengan ${booking.trainerName}? Uang kamu dikembalikan penuh.`
          : `Batalkan sesi dengan ${booking.trainerName}? Sesi mulai kurang dari ${CANCEL_REFUND_HOURS} jam lagi, jadi uang TIDAK dikembalikan.`
      )
    ) {
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/bookings/${booking.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "CANCELLED" }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "Gagal membatalkan booking.");
      }
      setFeedback({
        type: "info",
        text: data.refund
          ? "Sesi dibatalkan. Refund sedang diproses admin."
          : paid
            ? "Sesi dibatalkan tanpa refund."
            : "Booking dibatalkan.",
      });
      router.refresh();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Terjadi kesalahan.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  const activeTrainer = trainers.find((t) => t.id === trainerId);

  const feedbackView = feedback && (
    <div
      role={feedback.type === "error" ? "alert" : "status"}
      className={`mt-4 rounded-xl border p-4 text-sm ${
        feedback.type === "error"
          ? "border-rose-200 bg-rose-50 text-rose-800"
          : "border-emerald-200 bg-emerald-50 text-emerald-900 flex flex-wrap items-center justify-between gap-3"
      }`}
    >
      <span>{feedback.text}</span>
      {feedback.orderId && feedback.gateway === "mock" && PAYMENT_SIMULATION && (
        <Button
          variant="secondary"
          disabled={submitting}
          onClick={() => void handleSimulatePaid(feedback.orderId!)}
        >
          Simulasi Bayar Lunas (Dev)
        </Button>
      )}
    </div>
  );

  return (
    <div className="space-y-6">
      <Card>
        <h2 className="text-lg font-bold text-slate-900">
          Booking Personal Trainer
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Pilih trainer, lalu tentukan tanggal dan slot jam (WIB). Database otomatis menolak pemesanan ganda di jam yang sama.
        </p>

        {!hasMembership && (
          <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            Booking trainer hanya untuk member dengan membership aktif.{" "}
            <a href="#beli-membership" className="font-semibold underline">
              Beli paket dulu
            </a>
          </p>
        )}

        {feedbackView}

        <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {trainers.map((t) => (
            <div
              key={t.id}
              className="flex flex-col overflow-hidden rounded-2xl border border-slate-200"
            >
              {t.photoUrl ? (
                <img
                  src={t.photoUrl}
                  alt={`Foto ${t.fullName}`}
                  loading="lazy"
                  width={500}
                  height={360}
                  className="h-48 w-full object-cover"
                />
              ) : (
                <div
                  className="flex h-48 w-full items-center justify-center bg-slate-100 text-3xl font-extrabold text-slate-500"
                  aria-hidden="true"
                >
                  {initialsOf(t.fullName)}
                </div>
              )}
              <div className="flex-1 p-5">
                <h3 className="text-lg font-bold text-slate-900">{t.fullName}</h3>
                <p className="mt-1 text-sm text-slate-600">{t.specialization}</p>
                <p className="mt-3 text-sm font-semibold text-slate-900">
                  {formatRupiah(t.hourlyRate)}{" "}
                  <span className="font-normal text-slate-500">/ jam</span>
                </p>
              </div>
              <div className="border-t border-slate-100 px-5 py-4">
                <Button
                  className="w-full bg-[#111312] text-[#F6F7F6] hover:bg-[#242826]"
                  disabled={!hasMembership}
                  onClick={() => openBooking(t.id)}
                >
                  {hasMembership ? "Booking Sesi" : "Perlu membership aktif"}
                </Button>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <dialog
        ref={dialogRef}
        aria-labelledby="booking-dialog-title"
        onClose={() => {
          if (embedToken) {
            window.snap?.hide?.();
            setEmbedToken(null);
            setSelectedSlot(null);
            router.refresh();
          }
        }}
        className="m-auto w-[min(92vw,40rem)] rounded-2xl border border-slate-200 bg-white p-0 shadow-xl backdrop:bg-slate-950/60"
      >
        <div className="p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3 id="booking-dialog-title" className="text-lg font-bold text-slate-900">
                Booking {activeTrainer?.fullName ?? "Personal Trainer"}
              </h3>
              <p className="mt-1 text-sm text-slate-600">
                Booking paling lambat {BOOKING_MIN_LEAD_HOURS} jam sebelum sesi dan paling jauh {BOOKING_MAX_DAYS} hari ke depan (WIB).
              </p>
            </div>
            <Button
              variant="ghost"
              aria-label="Tutup"
              onClick={() => dialogRef.current?.close()}
              className="min-h-[40px] px-2.5"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </Button>
          </div>

          {feedbackView}

        <form onSubmit={(e) => e.preventDefault()} className="mt-5 space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="booking-trainer">Pilih Personal Trainer</Label>
              <select
                id="booking-trainer"
                disabled={Boolean(embedToken)}
                value={trainerId}
                onChange={(e) => {
                  setTrainerId(e.target.value);
                  setSelectedSlot(null);
                }}
                className="w-full min-h-[48px] rounded-lg border border-slate-400 bg-white px-3.5 text-base text-slate-900"
              >
                {trainers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.fullName} — {formatRupiah(t.hourlyRate)}/jam
                  </option>
                ))}
              </select>
            </div>

            <div>
              <Label htmlFor="booking-date">Tanggal Sesi (WIB)</Label>
              <Input
                id="booking-date"
                type="date"
                disabled={Boolean(embedToken)}
                min={getTodayJakartaDateStr()}
                max={lastBookableDate()}
                value={dateStr}
                onChange={(e) => {
                  setDateStr(e.target.value);
                  setSelectedSlot(null);
                }}
              />
            </div>
          </div>

          <div>
            <span className="block text-sm font-semibold text-slate-800 mb-2">
              Slot Tersedia {activeTrainer ? `(${activeTrainer.specialization})` : ""}
            </span>
            {loadingSlots ? (
              <p className="text-sm text-slate-500">Memuat jadwal tersedia...</p>
            ) : slots.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-300 p-4 text-sm text-slate-500">
                Tidak ada slot kosong pada tanggal ini. Coba pilih tanggal atau trainer lain.
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {slots.map((slot) => {
                  const isSelected = selectedSlot?.startIso === slot.startIso;
                  return (
                    <button
                      key={slot.startIso}
                      type="button"
                      aria-pressed={isSelected}
                      disabled={Boolean(embedToken)}
                      onClick={() => setSelectedSlot(slot)}
                      className={`min-h-[44px] rounded-xl border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                        isSelected
                          ? "border-emerald-600 bg-emerald-600 text-slate-900"
                          : "border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
                      }`}
                    >
                      <Clock className="inline h-3.5 w-3.5 mr-1" aria-hidden="true" />
                      {slot.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div>
            <Label htmlFor="booking-notes">Catatan Tujuan Latihan (Opsional)</Label>
            <Input
              id="booking-notes"
              type="text"
              disabled={Boolean(embedToken)}
              maxLength={300}
              placeholder="Contoh: Fokus upper body & koreksi teknik squat"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          {selectedSlot && !isRefundableCancel(new Date(selectedSlot.startIso)) ? (
            <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              Sesi ini mulai kurang dari {CANCEL_REFUND_HOURS} jam lagi. Kalau kamu membatalkan setelah bayar, uang tidak kembali.
            </p>
          ) : (
            <p className="text-sm text-slate-600">
              Batal paling lambat {CANCEL_REFUND_HOURS} jam sebelum sesi: uang kembali penuh. Lewat dari itu uang tidak kembali. Kalau trainer yang batal, uang selalu kembali penuh.
            </p>
          )}

          {selectedSlot && activeTrainer ? (
            <PaymentMethodCard
              item={`Sesi ${activeTrainer.fullName}`}
              detail={formatJakartaDateTime(selectedSlot.startIso)}
              price={activeTrainer.hourlyRate}
              busy={submitting}
              onOnline={() => void handleBook()}
              embedToken={embedToken}
              onEmbedOutcome={(outcome) => {
                setFeedback({ type: outcome === "error" ? "error" : "info", text: snapOutcomeMessage(outcome) });
                window.snap?.hide?.();
                setEmbedToken(null);
                setSelectedSlot(null);
                // The dialog would cover the "Pembayaran berhasil" notice.
                if (outcome === "success" || outcome === "pending") dialogRef.current?.close();
                router.refresh();
              }}
              onCloseEmbed={() => {
                window.snap?.hide?.();
                setEmbedToken(null);
                setSelectedSlot(null);
                dialogRef.current?.close();
                router.refresh();
              }}
            />
          ) : (
            <Button disabled className="w-full sm:w-auto">
              Pilih Slot Terlebih Dahulu
            </Button>
          )}
        </form>
        </div>
      </dialog>

      {bookings.length > 0 && (
        <Card>
          <h2 className="text-lg font-bold text-slate-900">
            Jadwal Booking Trainer Anda
          </h2>
          <div className="mt-4 space-y-3">
            {bookings.map((b) => (
              <div
                key={b.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Calendar className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                    <span className="font-bold text-slate-900">{b.trainerName}</span>
                    <Badge
                      tone={
                        b.status === "CONFIRMED"
                          ? "emerald"
                          : b.status === "PENDING_PAYMENT"
                            ? "amber"
                            : b.status === "COMPLETED"
                              ? "sky"
                              : "slate"
                      }
                    >
                      {STATUS_LABEL[b.status] ?? b.status}
                    </Badge>
                    {b.refund && (
                      <Badge tone={b.refund === "DONE" ? "emerald" : "amber"}>
                        {b.refund === "DONE" ? "Sudah direfund" : "Refund diproses"}
                      </Badge>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    {formatJakartaDateTime(b.sessionStart)} —{" "}
                    {formatJakartaDateTime(b.sessionEnd)}
                  </p>
                  {b.cancelReason && (
                    <p className="mt-1 text-xs text-slate-600">Dibatalkan pihak gym: {b.cancelReason}</p>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  {b.status === "PENDING_PAYMENT" &&
                    b.latestOrderId &&
                    PAYMENT_SIMULATION && (
                      <Button
                        variant="secondary"
                        disabled={submitting}
                        onClick={() => void handleSimulatePaid(b.latestOrderId!)}
                      >
                        Simulasi Lunas
                      </Button>
                    )}
                  {b.status === "PENDING_PAYMENT" && (
                    <Button disabled={submitting} onClick={() => void handleContinuePayment(b.id)}>
                      Lanjut Bayar
                    </Button>
                  )}
                  {b.status === "PENDING_PAYMENT" && b.latestOrderId && (
                    <CheckPaymentButton orderId={b.latestOrderId} />
                  )}
                  {(b.status === "PENDING_PAYMENT" || (b.status === "CONFIRMED" && !b.hasStarted)) && (
                    <Button
                      variant="outline"
                      disabled={submitting}
                      onClick={() => void handleCancelBooking(b)}
                    >
                      Batalkan
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
          {pageCount > 1 && (
            <nav aria-label="Halaman booking" className="mt-4 flex items-center justify-center gap-4 text-sm">
              {page > 1 && (
                <Link scroll={false} href={`/dashboard?bookingPage=${page - 1}`} className="py-2 font-semibold text-slate-900 underline">
                  Sebelumnya
                </Link>
              )}
              <span className="tabular-nums text-slate-600">
                Halaman {page} dari {pageCount}
              </span>
              {page < pageCount && (
                <Link scroll={false} href={`/dashboard?bookingPage=${page + 1}`} className="py-2 font-semibold text-slate-900 underline">
                  Berikutnya
                </Link>
              )}
            </nav>
          )}
        </Card>
      )}
    </div>
  );
}

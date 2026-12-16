"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Calendar, Clock, X } from "lucide-react";
import { Badge, Button, Card, Input, Label } from "@/components/ui/primitives";
import { CheckPaymentButton } from "@/components/dashboard/CheckPaymentButton";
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
}

interface SlotOption {
  startIso: string;
  endIso: string;
  label: string;
}

export function TrainerBookingSection({
  trainers,
  bookings,
  preselectedTrainerId,
}: {
  trainers: TrainerOption[];
  bookings: BookingItem[];
  preselectedTrainerId?: string;
}) {
  const router = useRouter();
  const [trainerId, setTrainerId] = useState<string>(
    preselectedTrainerId || trainers[0]?.id || ""
  );
  const [dateStr, setDateStr] = useState<string>(getTodayJakartaDateStr());
  const [slots, setSlots] = useState<SlotOption[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<SlotOption | null>(null);
  const [notes, setNotes] = useState<string>("");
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
    if (preselectedTrainerId) dialogRef.current?.showModal();
  }, [preselectedTrainerId]);

  function openBooking(id: string) {
    setTrainerId(id);
    setSelectedSlot(null);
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

  async function handleBook(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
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

      if (data.checkout?.redirectUrl) {
        window.location.assign(data.checkout.redirectUrl); // same tab: popups after an await are blocked on mobile
      }

      setFeedback({
        type: "info",
        text: `Slot dikunci selama 15 menit (${data.payment.orderId}). Selesaikan pembayaran untuk konfirmasi.`,
        orderId: data.payment.orderId,
        gateway: data.checkout?.gateway,
      });
      setSelectedSlot(null);
      setNotes("");
      dialogRef.current?.close();
      router.refresh();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Gagal melakukan booking.",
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
        text: "Booking trainer berhasil dikonfirmasi (CONFIRMED)!",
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

  async function handleCancelBooking(bookingId: string) {
    setSubmitting(true);
    try {
      const res = await fetch(`/api/bookings/${bookingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "CANCELLED" }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error ?? "Gagal membatalkan booking.");
      }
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
      {feedback.orderId && feedback.gateway === "mock" && (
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
                <Button className="w-full bg-[#111312] text-[#F6F7F6] hover:bg-[#242826]" onClick={() => openBooking(t.id)}>
                  Booking Sesi
                </Button>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <dialog
        ref={dialogRef}
        aria-labelledby="booking-dialog-title"
        className="m-auto w-[min(92vw,40rem)] rounded-2xl border border-slate-200 bg-white p-0 shadow-xl backdrop:bg-slate-950/60"
      >
        <div className="p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3 id="booking-dialog-title" className="text-lg font-bold text-slate-900">
                Booking {activeTrainer?.fullName ?? "Personal Trainer"}
              </h3>
              <p className="mt-1 text-sm text-slate-600">
                Pilih tanggal dan slot jam (WIB).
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

        <form onSubmit={handleBook} className="mt-5 space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="booking-trainer">Pilih Personal Trainer</Label>
              <select
                id="booking-trainer"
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
                min={getTodayJakartaDateStr()}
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
              maxLength={300}
              placeholder="Contoh: Fokus upper body & koreksi teknik squat"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <Button
            type="submit"
            disabled={!selectedSlot || submitting}
            className="w-full sm:w-auto"
          >
            {submitting
              ? "Mengunci Slot..."
              : selectedSlot && activeTrainer
                ? `Booking ${selectedSlot.label} (${formatRupiah(activeTrainer.hourlyRate)})`
                : "Pilih Slot Terlebih Dahulu"}
          </Button>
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
                  <div className="flex items-center gap-2">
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
                      {b.status}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    {formatJakartaDateTime(b.sessionStart)} —{" "}
                    {formatJakartaDateTime(b.sessionEnd)}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {b.status === "PENDING_PAYMENT" &&
                    b.latestOrderId &&
                    process.env.NODE_ENV !== "production" && (
                      <Button
                        variant="secondary"
                        disabled={submitting}
                        onClick={() => void handleSimulatePaid(b.latestOrderId!)}
                      >
                        Simulasi Lunas
                      </Button>
                    )}
                  {b.status === "PENDING_PAYMENT" && b.latestOrderId && (
                    <CheckPaymentButton orderId={b.latestOrderId} />
                  )}
                  {/* Paid (CONFIRMED) sessions are cancelled by trainer/admin, who handle the refund. */}
                  {b.status === "PENDING_PAYMENT" && (
                    <Button
                      variant="outline"
                      disabled={submitting}
                      onClick={() => void handleCancelBooking(b.id)}
                    >
                      Batalkan
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

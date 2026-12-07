"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, Card, Input, Label } from "@/components/ui/primitives";
import { formatJakartaDateTime } from "@/lib/timezone";

const DAY_NAMES = [
  "Minggu",
  "Senin",
  "Selasa",
  "Rabu",
  "Kamis",
  "Jumat",
  "Sabtu",
];

export interface TrainerScheduleRow {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
}

export interface TrainerBookingRow {
  id: string;
  memberName: string;
  memberEmail: string;
  sessionStart: string;
  sessionEnd: string;
  status: string;
  notes: string | null;
}

export function TrainerWorkspace({
  trainerId,
  initialSchedules,
  bookings,
}: {
  trainerId: string;
  initialSchedules: TrainerScheduleRow[];
  bookings: TrainerBookingRow[];
}) {
  const router = useRouter();
  const [schedules, setSchedules] = useState<TrainerScheduleRow[]>(
    initialSchedules.length > 0
      ? initialSchedules
      : [{ dayOfWeek: 1, startTime: "08:00", endTime: "17:00" }]
  );
  const [timeOffStart, setTimeOffStart] = useState("");
  const [timeOffEnd, setTimeOffEnd] = useState("");
  const [timeOffReason, setTimeOffReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function handleSaveSchedule(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/trainers/schedule", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trainerId, schedules }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Gagal menyimpan jadwal.");
      setMessage("Jadwal mingguan trainer berhasil diperbarui.");
      router.refresh();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Error.");
    } finally {
      setBusy(false);
    }
  }

  async function handleAddTimeOff(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!timeOffStart || !timeOffEnd) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/trainers/schedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          trainerId,
          startAt: new Date(`${timeOffStart}:00+07:00`).toISOString(),
          endAt: new Date(`${timeOffEnd}:00+07:00`).toISOString(),
          reason: timeOffReason.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Gagal menambah cuti.");
      setTimeOffStart("");
      setTimeOffEnd("");
      setTimeOffReason("");
      setMessage("Jadwal libur/cuti trainer tersimpan.");
      router.refresh();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Error.");
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateBooking(
    bookingId: string,
    status: "COMPLETED" | "CANCELLED"
  ) {
    setBusy(true);
    try {
      const res = await fetch(`/api/bookings/${bookingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) {
        const d = await res.json();
        throw new Error(d.error ?? "Gagal update booking.");
      }
      router.refresh();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Error.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-8">
      {message && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          {message}
        </div>
      )}

      <Card>
        <h2 className="text-lg font-bold text-slate-900">
          Daftar Sesi Member
        </h2>
        <div className="mt-4 space-y-3">
          {bookings.length === 0 ? (
            <p className="text-sm text-slate-500">Belum ada sesi terjadwal.</p>
          ) : (
            bookings.map((b) => (
              <div
                key={b.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-900">{b.memberName}</span>
                    <Badge
                      tone={
                        b.status === "CONFIRMED"
                          ? "emerald"
                          : b.status === "COMPLETED"
                            ? "sky"
                            : "amber"
                      }
                    >
                      {b.status}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    {formatJakartaDateTime(b.sessionStart)} —{" "}
                    {formatJakartaDateTime(b.sessionEnd)}
                  </p>
                  {b.notes && (
                    <p className="mt-1 text-xs text-slate-500">Catatan: {b.notes}</p>
                  )}
                </div>

                {b.status === "CONFIRMED" && (
                  <div className="flex gap-2">
                    <Button
                      disabled={busy}
                      onClick={() => void handleUpdateBooking(b.id, "COMPLETED")}
                    >
                      Tandai Selesai
                    </Button>
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={() => void handleUpdateBooking(b.id, "CANCELLED")}
                    >
                      Batalkan
                    </Button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="text-lg font-bold text-slate-900">
            Jadwal Rutin Mingguan (WIB)
          </h2>
          <form onSubmit={handleSaveSchedule} className="mt-4 space-y-3">
            {schedules.map((row, idx) => (
              <div key={idx} className="grid grid-cols-3 gap-2 items-center">
                <select
                  aria-label={`Hari baris ${idx + 1}`}
                  value={row.dayOfWeek}
                  onChange={(e) => {
                    const next = [...schedules];
                    next[idx] = { ...row, dayOfWeek: Number(e.target.value) };
                    setSchedules(next);
                  }}
                  className="min-h-[44px] rounded-lg border border-slate-300 px-2 text-sm"
                >
                  {DAY_NAMES.map((name, dayIdx) => (
                    <option key={dayIdx} value={dayIdx}>
                      {name}
                    </option>
                  ))}
                </select>
                <Input
                  type="time"
                  aria-label={`Jam mulai baris ${idx + 1}`}
                  value={row.startTime}
                  onChange={(e) => {
                    const next = [...schedules];
                    next[idx] = { ...row, startTime: e.target.value };
                    setSchedules(next);
                  }}
                />
                <Input
                  type="time"
                  aria-label={`Jam selesai baris ${idx + 1}`}
                  value={row.endTime}
                  onChange={(e) => {
                    const next = [...schedules];
                    next[idx] = { ...row, endTime: e.target.value };
                    setSchedules(next);
                  }}
                />
              </div>
            ))}

            <div className="flex flex-wrap gap-2 pt-2">
              <Button
                variant="outline"
                onClick={() =>
                  setSchedules((prev) => [
                    ...prev,
                    { dayOfWeek: 1, startTime: "08:00", endTime: "17:00" },
                  ])
                }
              >
                + Tambah Hari
              </Button>
              <Button type="submit" disabled={busy}>
                Simpan Jadwal
              </Button>
            </div>
          </form>
        </Card>

        <Card>
          <h2 className="text-lg font-bold text-slate-900">
            Blokir Waktu / Cuti (TrainerTimeOff)
          </h2>
          <form onSubmit={handleAddTimeOff} className="mt-4 space-y-4">
            <div>
              <Label htmlFor="timeoff-start">Mulai Cuti (WIB)</Label>
              <Input
                id="timeoff-start"
                type="datetime-local"
                required
                value={timeOffStart}
                onChange={(e) => setTimeOffStart(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="timeoff-end">Selesai Cuti (WIB)</Label>
              <Input
                id="timeoff-end"
                type="datetime-local"
                required
                value={timeOffEnd}
                onChange={(e) => setTimeOffEnd(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="timeoff-reason">Alasan (Opsional)</Label>
              <Input
                id="timeoff-reason"
                type="text"
                value={timeOffReason}
                onChange={(e) => setTimeOffReason(e.target.value)}
              />
            </div>
            <Button type="submit" disabled={busy}>
              Simpan Blokir Waktu
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, Card, Input, Label } from "@/components/ui/primitives";
import type { ScheduleWindow } from "@/lib/booking";
import { BOOKING_MAX_DAYS, GYM_TIMEZONE } from "@/lib/env";
import { formatJakartaDateTime, formatJakartaTime, parseJakartaDateTime } from "@/lib/timezone";
import {
  DAY_NAMES,
  SESSION_STATUS_LABEL,
  type GroupedSessions,
  type TrainerSession,
} from "@/lib/trainer-sessions";
import { cn } from "@/lib/utils";

export interface TrainerTimeOffRow {
  id: string;
  startAt: string;
  endAt: string;
  reason: string | null;
}

const dayLabel = new Intl.DateTimeFormat("id-ID", {
  timeZone: GYM_TIMEZONE,
  weekday: "long",
  day: "numeric",
  month: "short",
});

// Monday first, the way the gym week reads.
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

export function TrainerWorkspace({
  nowIso,
  grouped,
  schedules,
  timeOffs,
}: {
  nowIso: string;
  grouped: GroupedSessions;
  schedules: ScheduleWindow[];
  timeOffs: TrainerTimeOffRow[];
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [cancelId, setCancelId] = useState<string | null>(null);
  const [reason, setReason] = useState("");

  async function updateSession(
    session: TrainerSession,
    update: { status: "COMPLETED" } | { status: "CANCELLED"; reason: string }
  ) {
    setBusyId(session.id);
    setErrors((prev) => {
      const next = { ...prev };
      delete next[session.id];
      return next;
    });
    try {
      const res = await fetch(`/api/bookings/${session.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(update),
      });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        throw new Error(data.error ?? "Gagal memperbarui sesi.");
      }
      setCancelId(null);
      router.refresh();
    } catch (err) {
      setErrors((prev) => ({
        ...prev,
        [session.id]: err instanceof Error ? err.message : "Gagal memperbarui sesi.",
      }));
    } finally {
      setBusyId(null);
    }
  }

  function sessionRow(session: TrainerSession, canComplete: boolean, showDate = false) {
    const highlighted = session.id === grouped.highlightId;
    const busy = busyId === session.id;
    return (
      <li
        key={session.id}
        className={cn(
          "rounded-xl border p-4",
          highlighted ? "border-emerald-400 bg-emerald-50" : "border-slate-200 bg-white"
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            {showDate && (
              <p className="text-xs font-semibold capitalize text-amber-700">
                {dayLabel.format(new Date(session.sessionStart))}
              </p>
            )}
            <p className="inline-flex flex-wrap items-center gap-2 text-xs font-semibold tabular-nums text-slate-600">
              <span className="rounded-lg bg-[#111312] px-2.5 py-1 text-[#C8F904]">
                {formatJakartaTime(session.sessionStart)}–{formatJakartaTime(session.sessionEnd)} WIB
              </span>
              {highlighted && <span className="text-emerald-700">Berikutnya</span>}
            </p>
            <p className="truncate text-base font-bold text-slate-900">{session.memberName}</p>
            {session.notes && <p className="mt-1 text-xs text-slate-500">Catatan: {session.notes}</p>}
          </div>
          {session.status === "COMPLETED" ? (
            <Badge tone="sky">{SESSION_STATUS_LABEL.COMPLETED}</Badge>
          ) : (
            <div className="flex items-center gap-1">
              {canComplete && (
                <Button disabled={busy} onClick={() => void updateSession(session, { status: "COMPLETED" })}>
                  Selesai
                </Button>
              )}
              {session.sessionStart > nowIso && (
                <button
                  type="button"
                  disabled={busy}
                  aria-expanded={cancelId === session.id}
                  onClick={() => {
                    setReason("");
                    setCancelId(cancelId === session.id ? null : session.id);
                  }}
                  className="min-h-[44px] rounded-lg px-3 text-xs font-medium text-slate-500 underline-offset-2 hover:text-rose-700 hover:underline disabled:opacity-50"
                >
                  Batalkan
                </button>
              )}
            </div>
          )}
        </div>
        {cancelId === session.id && (
          <form
            className="mt-3 space-y-2 border-t border-slate-200 pt-3"
            onSubmit={(e) => {
              e.preventDefault();
              void updateSession(session, { status: "CANCELLED", reason });
            }}
          >
            <Label htmlFor={`cancel-reason-${session.id}`}>Alasan batal (dilihat member)</Label>
            <Input
              id={`cancel-reason-${session.id}`}
              type="text"
              required
              minLength={3}
              maxLength={300}
              placeholder="Contoh: Sakit"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <p className="text-xs text-slate-500">
              Uang {session.memberName} dikembalikan penuh. Admin diberi tahu untuk refund.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" variant="danger" disabled={busy}>
                Batalkan sesi
              </Button>
              <Button variant="outline" disabled={busy} onClick={() => setCancelId(null)}>
                Tidak jadi
              </Button>
            </div>
          </form>
        )}
        {errors[session.id] && (
          <p role="alert" className="mt-2 text-sm text-rose-700">
            {errors[session.id]}
          </p>
        )}
      </li>
    );
  }

  const doneToday = grouped.today.filter((s) => s.status === "COMPLETED").length;
  // Schedules come Sunday-first from the DB; show them Monday-first.
  const sortedSchedules = [...schedules].sort(
    (a, b) =>
      WEEK_ORDER.indexOf(a.dayOfWeek) - WEEK_ORDER.indexOf(b.dayOfWeek) ||
      a.startTime.localeCompare(b.startTime)
  );

  return (
    <div className="space-y-6">
      <Card className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Sesi hari ini</p>
          <p className="mt-2 text-3xl font-extrabold tabular-nums text-slate-900">
            {grouped.today.length} Sesi
          </p>
        </div>
        <p className="text-sm tabular-nums text-slate-600">
          {doneToday} selesai • {grouped.today.length - doneToday} terjadwal
        </p>
      </Card>

      <div className="grid items-start gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          <Card>
            <h2 className="text-lg font-bold text-slate-900">
              Hari ini · <span className="capitalize">{dayLabel.format(new Date(nowIso))}</span>
            </h2>
            {grouped.today.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">Tidak ada sesi hari ini.</p>
            ) : (
              <ul className="mt-4 space-y-3">
                {grouped.today.map((s) => sessionRow(s, true))}
              </ul>
            )}
          </Card>

          {grouped.overdue.length > 0 && (
            <Card className="border-amber-200">
              <h2 className="text-lg font-bold text-slate-900">Belum ditandai selesai</h2>
              <p className="mt-1 text-xs text-slate-500">Sesi hari sebelumnya yang masih terjadwal.</p>
              <ul className="mt-4 space-y-3">
                {grouped.overdue.map((s) => sessionRow(s, true, true))}
              </ul>
            </Card>
          )}

          <Card>
            <h2 className="text-lg font-bold text-slate-900">Mendatang ({BOOKING_MAX_DAYS} hari)</h2>
            {grouped.upcoming.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">Belum ada sesi terjadwal.</p>
            ) : (
              <div className="mt-4 space-y-4">
                {grouped.upcoming.map((group) => (
                  <section key={group.date} aria-label={group.date}>
                    <h3 className="mb-2 text-sm font-semibold capitalize text-slate-600">
                      {dayLabel.format(parseJakartaDateTime(group.date, "12:00"))}
                    </h3>
                    <ul className="space-y-3">
                      {group.sessions.map((s) => sessionRow(s, false))}
                    </ul>
                  </section>
                ))}
              </div>
            )}
          </Card>
        </div>

        <div className="lg:col-span-5">
          <Card>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg font-bold text-slate-900">Jadwal kerja saya</h2>
              <span className="text-xs text-slate-500">Diatur oleh admin</span>
            </div>
            {sortedSchedules.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">Belum ada jam kerja. Hubungi admin.</p>
            ) : (
              <div className="mt-4 grid grid-cols-2 gap-2">
                {sortedSchedules.map((s) => (
                  <div
                    key={`${s.dayOfWeek}-${s.startTime}`}
                    className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-950"
                  >
                    <p className="text-xs font-semibold">{DAY_NAMES[s.dayOfWeek]}</p>
                    <p className="mt-0.5 text-sm font-bold tabular-nums">
                      {s.startTime}–{s.endTime}
                    </p>
                  </div>
                ))}
              </div>
            )}

            <h3 className="mt-5 text-sm font-bold text-slate-900">Cuti</h3>
            {timeOffs.length === 0 ? (
              <p className="mt-1 text-sm text-slate-500">Tidak ada cuti terjadwal.</p>
            ) : (
              <ul className="mt-2 space-y-1 text-sm text-slate-600">
                {timeOffs.map((t) => (
                  <li key={t.id}>
                    {formatJakartaDateTime(t.startAt)} – {formatJakartaDateTime(t.endAt)}
                    {t.reason && <span className="text-slate-500"> · {t.reason}</span>}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Card, Input, Label } from "@/components/ui/primitives";
import type { ScheduleWindow } from "@/lib/booking";
import { formatJakartaDateTime } from "@/lib/timezone";
import { DAY_NAMES } from "@/lib/trainer-sessions";

interface AdminTrainer {
  id: string;
  fullName: string;
  schedules: ScheduleWindow[];
  timeOffs: { id: string; startAt: string; endAt: string; reason: string | null }[];
}

async function send(url: string, method: string, body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error ?? "Permintaan gagal.");
  }
}

export function AdminTrainerSchedule({ trainers }: { trainers: AdminTrainer[] }) {
  const [selectedId, setSelectedId] = useState(trainers[0]?.id ?? "");
  const selected = trainers.find((t) => t.id === selectedId);

  return (
    <Card>
      <h2 className="text-lg font-bold text-slate-900">Jadwal &amp; Cuti Trainer</h2>
      {trainers.length === 0 ? (
        <p className="mt-2 text-sm text-slate-500">Belum ada trainer. Jadikan user trainer di bagian Pengguna.</p>
      ) : (
        <>
          <div className="mt-4 max-w-xs">
            <Label htmlFor="admin-trainer-select">Trainer</Label>
            <select
              id="admin-trainer-select"
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="min-h-[44px] w-full rounded-lg border border-slate-300 px-2 text-sm"
            >
              {trainers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.fullName}
                </option>
              ))}
            </select>
          </div>
          {/* key: switching trainer reloads the form from that trainer's saved data. */}
          {selected && <TrainerScheduleEditor key={selected.id} trainer={selected} />}
        </>
      )}
    </Card>
  );
}

function TrainerScheduleEditor({ trainer }: { trainer: AdminTrainer }) {
  const router = useRouter();
  const [rows, setRows] = useState<ScheduleWindow[]>(trainer.schedules);
  const [busy, setBusy] = useState(false);
  const [scheduleMsg, setScheduleMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [offMsg, setOffMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [offStart, setOffStart] = useState("");
  const [offEnd, setOffEnd] = useState("");
  const [offReason, setOffReason] = useState("");

  function updateRow(idx: number, patch: Partial<ScheduleWindow>) {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  }

  async function run(action: () => Promise<void>, setMsg: typeof setScheduleMsg, okText: string) {
    setBusy(true);
    setMsg(null);
    try {
      await action();
      setMsg({ ok: true, text: okText });
      router.refresh();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "Permintaan gagal." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-6 grid gap-8 lg:grid-cols-2">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(
            () => send("/api/trainers/schedule", "PUT", { trainerId: trainer.id, schedules: rows }),
            setScheduleMsg,
            "Jam kerja tersimpan."
          );
        }}
      >
        <h3 className="font-bold text-slate-900">Jam kerja mingguan (WIB)</h3>
        <div className="mt-3 space-y-2">
          {rows.length === 0 && <p className="text-sm text-slate-500">Belum ada jam kerja.</p>}
          {rows.map((row, idx) => (
            <div key={idx} className="grid grid-cols-[1fr_1fr_1fr_auto] items-center gap-2">
              <select
                aria-label={`Hari baris ${idx + 1}`}
                value={row.dayOfWeek}
                onChange={(e) => updateRow(idx, { dayOfWeek: Number(e.target.value) })}
                className="min-h-[44px] rounded-lg border border-slate-300 px-2 text-sm"
              >
                {DAY_NAMES.map((name, day) => (
                  <option key={day} value={day}>
                    {name}
                  </option>
                ))}
              </select>
              <Input
                type="time"
                aria-label={`Jam mulai baris ${idx + 1}`}
                value={row.startTime}
                onChange={(e) => updateRow(idx, { startTime: e.target.value })}
              />
              <Input
                type="time"
                aria-label={`Jam selesai baris ${idx + 1}`}
                value={row.endTime}
                onChange={(e) => updateRow(idx, { endTime: e.target.value })}
              />
              <Button
                type="button"
                variant="ghost"
                aria-label={`Hapus baris ${idx + 1}`}
                onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
              >
                Hapus
              </Button>
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => setRows((prev) => [...prev, { dayOfWeek: 1, startTime: "08:00", endTime: "17:00" }])}
          >
            + Tambah hari
          </Button>
          <Button type="submit" disabled={busy}>
            Simpan jam kerja
          </Button>
        </div>
        {scheduleMsg && (
          <p role={scheduleMsg.ok ? "status" : "alert"} className={`mt-2 text-sm ${scheduleMsg.ok ? "text-emerald-700" : "text-rose-700"}`}>
            {scheduleMsg.text}
          </p>
        )}
      </form>

      <div>
        <h3 className="font-bold text-slate-900">Cuti</h3>
        {trainer.timeOffs.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">Tidak ada cuti terjadwal.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {trainer.timeOffs.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm">
                <span className="text-slate-700">
                  {formatJakartaDateTime(t.startAt)} – {formatJakartaDateTime(t.endAt)}
                  {t.reason && <span className="text-slate-500"> · {t.reason}</span>}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => {
                    if (!window.confirm(`Hapus cuti ${trainer.fullName} ${formatJakartaDateTime(t.startAt)}?`)) return;
                    void run(
                      () => send(`/api/trainers/schedule?timeOffId=${t.id}`, "DELETE"),
                      setOffMsg,
                      "Cuti dihapus."
                    );
                  }}
                >
                  Hapus
                </Button>
              </li>
            ))}
          </ul>
        )}

        <form
          className="mt-4 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void run(
              async () => {
                await send("/api/trainers/schedule", "POST", {
                  trainerId: trainer.id,
                  startAt: new Date(`${offStart}:00+07:00`).toISOString(),
                  endAt: new Date(`${offEnd}:00+07:00`).toISOString(),
                  reason: offReason.trim() || undefined,
                });
                setOffStart("");
                setOffEnd("");
                setOffReason("");
              },
              setOffMsg,
              "Cuti tersimpan."
            );
          }}
        >
          <div>
            <Label htmlFor="off-start">Mulai cuti (WIB)</Label>
            <Input id="off-start" type="datetime-local" required value={offStart} onChange={(e) => setOffStart(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="off-end">Selesai cuti (WIB)</Label>
            <Input id="off-end" type="datetime-local" required value={offEnd} onChange={(e) => setOffEnd(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="off-reason">Alasan (opsional)</Label>
            <Input id="off-reason" type="text" maxLength={300} value={offReason} onChange={(e) => setOffReason(e.target.value)} />
          </div>
          <Button type="submit" disabled={busy}>
            Tambah cuti
          </Button>
          {offMsg && (
            <p role={offMsg.ok ? "status" : "alert"} className={`text-sm ${offMsg.ok ? "text-emerald-700" : "text-rose-700"}`}>
              {offMsg.text}
            </p>
          )}
        </form>
      </div>
    </div>
  );
}

"use client";

import { useState, type ChangeEvent, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { useRouter } from "next/navigation";
import { readSheet } from "read-excel-file/browser";
import { Badge, Button, Card, Input, Label } from "@/components/ui/primitives";
import type { ScheduleWindow } from "@/lib/booking";
import { parseScheduleSheet, type TrainerWindows } from "@/lib/schedule-import";
import { applyShift, SHIFT_TEMPLATES, sameSchedule, WEEK_ORDER } from "@/lib/schedule-shift";
import { formatJakartaDateTime } from "@/lib/timezone";
import { DAY_NAMES } from "@/lib/trainer-sessions";

interface AdminTrainer {
  id: string;
  fullName: string;
  schedules: ScheduleWindow[];
  timeOffs: { id: string; startAt: string; endAt: string; reason: string | null }[];
}

const DAY_PRESETS = [
  { label: "Senin–Jumat", days: [1, 2, 3, 4, 5] },
  { label: "Sabtu–Minggu", days: [6, 0] },
  { label: "Semua", days: [1, 2, 3, 4, 5, 6, 0] },
];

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
  const router = useRouter();
  const [selectedId, setSelectedId] = useState(trainers[0]?.id ?? "");
  // The draft lives here so the overview can show unsaved changes next to the saved ones.
  const [rows, setRows] = useState<ScheduleWindow[]>(trainers[0]?.schedules ?? []);
  // Lifted up so the header's Simpan button can show the save state of the form below.
  const [busy, setBusy] = useState(false);
  const [importPreview, setImportPreview] = useState<TrainerWindows[] | null>(null);
  const [importMsg, setImportMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const selected = trainers.find((t) => t.id === selectedId);
  const dirty = selected ? !sameSchedule(rows, selected.schedules) : false;

  function selectTrainer(id: string) {
    if (id === selectedId) return;
    if (dirty && !window.confirm("Perubahan jam kerja yang belum disimpan akan hilang. Lanjut?")) return;
    setSelectedId(id);
    setRows(trainers.find((t) => t.id === id)?.schedules ?? []);
  }

  // Only reads the file. Nothing is saved until the admin confirms the preview.
  async function importExcel(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // lets the same file be picked again
    if (!file) return;
    setImportPreview(null);
    setImportMsg(null);
    if (!/\.xlsx$/i.test(file.name)) {
      setImportMsg({ ok: false, text: "Pakai file .xlsx. Di Excel: File > Simpan sebagai > Excel Workbook (.xlsx)." });
      return;
    }
    try {
      const { groups, errors } = parseScheduleSheet(await readSheet(file), trainers);
      if (errors.length > 0) {
        const more = errors.length > 3 ? ` (+${errors.length - 3} error lain)` : "";
        setImportMsg({ ok: false, text: errors.slice(0, 3).join(" ") + more });
        return;
      }
      setImportPreview(groups);
    } catch {
      setImportMsg({ ok: false, text: "File Excel tidak bisa dibaca." });
    }
  }

  async function saveImport() {
    if (!importPreview) return;
    setBusy(true);
    setImportMsg(null);
    try {
      await send("/api/trainers/schedule/bulk", "PUT", {
        trainers: importPreview.map((g) => ({ trainerId: g.trainerId, schedules: g.schedules })),
      });
      // The selected trainer's draft now matches what was just saved.
      const current = importPreview.find((g) => g.trainerId === selectedId);
      if (current) setRows(current.schedules);
      setImportMsg({ ok: true, text: `Jam kerja ${importPreview.length} trainer tersimpan dari Excel.` });
      setImportPreview(null);
      router.refresh();
    } catch (err) {
      setImportMsg({ ok: false, text: err instanceof Error ? err.message : "Permintaan gagal." });
    } finally {
      setBusy(false);
    }
  }

  if (trainers.length === 0) {
    return (
      <Card>
        <h2 className="text-lg font-bold text-slate-900">Kelola Jadwal &amp; Slot Trainer (WIB)</h2>
        <p className="mt-2 text-sm text-slate-500">Belum ada trainer. Jadikan user trainer di bagian Pengguna.</p>
      </Card>
    );
  }

  return (
    <Card>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Kelola Jadwal &amp; Slot Trainer (WIB)</h2>
          <p className="mt-1 text-sm text-slate-600">
            Atur jam kerja mingguan dan cuti yang menentukan slot booking member.
          </p>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <select
            aria-label="Pilih Personal Trainer"
            id="admin-trainer-select"
            value={selectedId}
            onChange={(e) => selectTrainer(e.target.value)}
            className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 sm:w-56 sm:flex-none"
          >
            {trainers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.fullName}
              </option>
            ))}
          </select>
          {selected && (
            <Button
              type="submit"
              form={`jam-kerja-${selected.id}`}
              disabled={busy}
              className="bg-[#111312] text-[#F6F7F6] hover:bg-[#242826]"
            >
              Simpan Jadwal
            </Button>
          )}
        </div>
      </div>

      <WeeklyOverview
        trainers={trainers}
        selectedId={selectedId}
        rows={rows}
        dirty={dirty}
        onSelect={selectTrainer}
        actions={
          <label
            className={`inline-flex min-h-[44px] cursor-pointer items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 ${
              busy ? "pointer-events-none opacity-50" : ""
            }`}
          >
            Import Excel
            <input type="file" accept=".xlsx" className="sr-only" disabled={busy} onChange={(e) => void importExcel(e)} />
          </label>
        }
      />

      {importMsg && (
        <p role={importMsg.ok ? "status" : "alert"} className={`mt-3 text-sm ${importMsg.ok ? "text-emerald-700" : "text-rose-700"}`}>
          {importMsg.text}
        </p>
      )}
      {importPreview && (
        <div className="mt-3 rounded-xl border border-[#111312] bg-white p-4">
          <p className="font-semibold text-slate-900">Pratinjau impor: {importPreview.length} trainer</p>
          <ul className="mt-2 space-y-1 text-sm text-slate-700">
            {importPreview.map((g) => (
              <li key={g.trainerId}>
                <span className="font-semibold text-slate-900">{g.fullName}</span>
                {" · "}
                {g.schedules.map((s) => `${DAY_NAMES[s.dayOfWeek].slice(0, 3)} ${s.startTime}–${s.endTime}`).join(", ")}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-slate-500">
            Jam kerja lama dari trainer di atas akan diganti. Trainer yang tidak ada di file tidak berubah.
          </p>
          {dirty && importPreview.some((g) => g.trainerId === selectedId) && (
            <p className="mt-1 text-xs font-semibold text-amber-700">
              Perubahan belum disimpan untuk {selected?.fullName} akan ikut hilang.
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              type="button"
              disabled={busy}
              onClick={() => void saveImport()}
              className="bg-[#111312] text-[#F6F7F6] hover:bg-[#242826]"
            >
              Terapkan ke {importPreview.length} trainer
            </Button>
            <Button type="button" variant="ghost" disabled={busy} onClick={() => setImportPreview(null)}>
              Batal
            </Button>
          </div>
        </div>
      )}

      {/* key: switching trainer resets the cuti form and the day picker. */}
      {selected && (
        <TrainerScheduleEditor
          key={selected.id}
          trainer={selected}
          rows={rows}
          setRows={setRows}
          busy={busy}
          setBusy={setBusy}
        />
      )}
    </Card>
  );
}

// One glance at every trainer's week, so nobody has to click through trainers one by one.
function WeeklyOverview({
  trainers,
  selectedId,
  rows,
  dirty,
  onSelect,
  actions,
}: {
  trainers: AdminTrainer[];
  selectedId: string;
  rows: ScheduleWindow[];
  dirty: boolean;
  onSelect: (id: string) => void;
  actions: ReactNode;
}) {
  return (
    <div className="mt-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3 className="font-bold text-slate-900">Jam kerja semua trainer</h3>
          <p className="text-xs text-slate-500">
            Klik nama trainer untuk mengedit. Excel: kolom Trainer, Hari, Jam mulai, Jam selesai.
          </p>
        </div>
        {actions}
      </div>
      <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full min-w-[760px] text-sm">
          <caption className="sr-only">Jam kerja mingguan semua trainer</caption>
          <thead className="bg-slate-50 text-xs font-semibold text-slate-500">
            <tr>
              <th scope="col" className="px-3 py-2 text-left">
                Trainer
              </th>
              {WEEK_ORDER.map((d) => (
                <th key={d} scope="col" className="px-2 py-2 text-center">
                  {DAY_NAMES[d].slice(0, 3)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {trainers.map((t) => {
              const isSelected = t.id === selectedId;
              const windows = isSelected ? rows : t.schedules;
              return (
                <tr key={t.id} className={isSelected ? "bg-[#C8F904]/15" : undefined}>
                  <th scope="row" className="px-3 py-2 text-left font-normal">
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => onSelect(t.id)}
                      className="cursor-pointer text-left font-semibold text-slate-900 hover:underline"
                    >
                      {t.fullName}
                    </button>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      {t.timeOffs.length > 0 && <Badge tone="amber">{t.timeOffs.length} cuti</Badge>}
                      {isSelected && dirty && (
                        <span className="text-xs font-semibold text-amber-700">Belum disimpan</span>
                      )}
                    </div>
                  </th>
                  {WEEK_ORDER.map((d) => {
                    const day = windows.filter((w) => w.dayOfWeek === d).sort((a, b) => a.startTime.localeCompare(b.startTime));
                    return (
                      <td key={d} className="px-2 py-2 text-center align-top">
                        {day.length === 0 ? (
                          <span className="text-xs text-slate-400">Libur</span>
                        ) : (
                          <div className="flex flex-col items-center gap-1">
                            {day.map((w, i) => (
                              <span
                                key={i}
                                className="whitespace-nowrap rounded bg-[#C8F904] px-1.5 py-0.5 text-xs font-semibold tabular-nums text-[#111312]"
                              >
                                {w.startTime}–{w.endTime}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function TrainerScheduleEditor({
  trainer,
  rows,
  setRows,
  busy,
  setBusy,
}: {
  trainer: AdminTrainer;
  rows: ScheduleWindow[];
  setRows: Dispatch<SetStateAction<ScheduleWindow[]>>;
  busy: boolean;
  setBusy: (value: boolean) => void;
}) {
  const router = useRouter();
  const [picked, setPicked] = useState<number[]>([]);
  const [shiftMsg, setShiftMsg] = useState<string | null>(null);
  const [scheduleMsg, setScheduleMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [offMsg, setOffMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [offStart, setOffStart] = useState("");
  const [offEnd, setOffEnd] = useState("");
  const [offReason, setOffReason] = useState("");

  function updateRow(idx: number, patch: Partial<ScheduleWindow>) {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  }

  function togglePick(day: number) {
    setPicked((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]));
  }

  // Applies to the draft only; nothing is saved until "Simpan Jadwal".
  function applyTemplate(template: (typeof SHIFT_TEMPLATES)[number]) {
    const days = WEEK_ORDER.filter((d) => picked.includes(d));
    setRows((prev) => applyShift(prev, picked, template.window));
    setShiftMsg(`${template.label} diterapkan ke ${days.map((d) => DAY_NAMES[d]).join(", ")}. Klik Simpan Jadwal untuk menyimpan.`);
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
        id={`jam-kerja-${trainer.id}`}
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

        <div className="mt-3 rounded-xl border border-slate-200 p-3">
          <p className="text-xs font-semibold text-slate-600">1. Pilih hari</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {DAY_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => setPicked(p.days)}
                className="min-h-[36px] cursor-pointer rounded-full border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {p.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setPicked([])}
              className="min-h-[36px] cursor-pointer rounded-full px-3 text-xs font-semibold text-slate-500 hover:bg-slate-100"
            >
              Kosongkan
            </button>
          </div>
          <div className="mt-2 grid grid-cols-4 gap-1.5 sm:grid-cols-7">
            {WEEK_ORDER.map((d) => {
              const on = picked.includes(d);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  onClick={() => togglePick(d)}
                  className={`min-h-[40px] cursor-pointer rounded-lg border text-xs font-semibold ${
                    on
                      ? "border-[#111312] bg-[#111312] text-[#C8F904]"
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {DAY_NAMES[d].slice(0, 3)}
                </button>
              );
            })}
          </div>

          <p className="mt-3 text-xs font-semibold text-slate-600">2. Pilih shift</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {SHIFT_TEMPLATES.map((t) => (
              <button
                key={t.key}
                type="button"
                disabled={picked.length === 0}
                onClick={() => applyTemplate(t)}
                className="min-h-[40px] cursor-pointer rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:text-slate-400"
              >
                {t.label}
                {t.window && (
                  <span className="ml-1 font-normal text-slate-500">
                    {t.window.startTime}–{t.window.endTime}
                  </span>
                )}
              </button>
            ))}
          </div>
          {shiftMsg && (
            <p role="status" className="mt-2 text-xs text-emerald-700">
              {shiftMsg}
            </p>
          )}
        </div>

        {rows.length === 0 && <p className="mt-3 text-sm text-slate-500">Belum ada jam kerja.</p>}
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {rows.map((row, idx) => (
            <div key={idx} className="space-y-2 rounded-xl bg-[#C8F904] p-3 text-[#111312]">
              <div className="flex items-center gap-2">
                <select
                  aria-label={`Hari baris ${idx + 1}`}
                  value={row.dayOfWeek}
                  onChange={(e) => updateRow(idx, { dayOfWeek: Number(e.target.value) })}
                  className="min-h-[40px] min-w-0 flex-1 rounded-lg border border-[#111312]/20 bg-white/80 px-2 text-sm font-semibold"
                >
                  {DAY_NAMES.map((name, day) => (
                    <option key={day} value={day}>
                      {name}
                    </option>
                  ))}
                </select>
                <Button
                  type="button"
                  variant="ghost"
                  aria-label={`Hapus baris ${idx + 1}`}
                  className="min-h-[40px] px-2 text-[#111312] hover:bg-black/10"
                  onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                >
                  Hapus
                </Button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Input
                  type="time"
                  aria-label={`Jam mulai baris ${idx + 1}`}
                  value={row.startTime}
                  onChange={(e) => updateRow(idx, { startTime: e.target.value })}
                  className="min-h-[40px] border-[#111312]/20 bg-white/80 px-2 py-1 text-sm"
                />
                <Input
                  type="time"
                  aria-label={`Jam selesai baris ${idx + 1}`}
                  value={row.endTime}
                  onChange={(e) => updateRow(idx, { endTime: e.target.value })}
                  className="min-h-[40px] border-[#111312]/20 bg-white/80 px-2 py-1 text-sm"
                />
              </div>
            </div>
          ))}
          <button
            type="button"
            onClick={() => setRows((prev) => [...prev, { dayOfWeek: 1, startTime: "08:00", endTime: "17:00" }])}
            className="flex min-h-[96px] cursor-pointer items-center justify-center rounded-xl border-2 border-dashed border-slate-300 text-sm font-semibold text-slate-600 hover:bg-slate-50"
          >
            + Tambah hari
          </button>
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

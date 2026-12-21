"use client";

import { Button, Input } from "@/components/ui/primitives";
import type { ScheduleWindow } from "@/lib/booking";
import { DAY_NAMES } from "@/lib/trainer-sessions";

const FIRST_SHIFT: ScheduleWindow = { dayOfWeek: 1, startTime: "08:00", endTime: "17:00" };

/** Editable weekly shifts (day + start + end, WIB). Used when adding a trainer and when editing one. */
export function ScheduleRows({
  rows,
  onChange,
}: {
  rows: ScheduleWindow[];
  onChange: (rows: ScheduleWindow[]) => void;
}) {
  function updateRow(idx: number, patch: Partial<ScheduleWindow>) {
    onChange(rows.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  }

  function addRow() {
    const last = rows.at(-1);
    // Same hours on the next day: the usual case, and it never overlaps the row above.
    onChange([...rows, last ? { ...last, dayOfWeek: (last.dayOfWeek + 1) % 7 } : FIRST_SHIFT]);
  }

  return (
    <div className="space-y-2">
      {rows.length === 0 && <p className="text-sm text-slate-500">Belum ada shift.</p>}
      {rows.map((row, idx) => (
        <div key={idx} className="grid grid-cols-[1fr_1fr_auto] items-center gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
          <select
            aria-label={`Hari shift ${idx + 1}`}
            value={row.dayOfWeek}
            onChange={(e) => updateRow(idx, { dayOfWeek: Number(e.target.value) })}
            className="col-span-3 min-h-[44px] rounded-lg border border-slate-300 px-2 text-sm sm:col-span-1"
          >
            {DAY_NAMES.map((name, day) => (
              <option key={day} value={day}>
                {name}
              </option>
            ))}
          </select>
          <Input
            type="time"
            required
            aria-label={`Jam mulai shift ${idx + 1}`}
            value={row.startTime}
            onChange={(e) => updateRow(idx, { startTime: e.target.value })}
          />
          <Input
            type="time"
            required
            aria-label={`Jam selesai shift ${idx + 1}`}
            value={row.endTime}
            onChange={(e) => updateRow(idx, { endTime: e.target.value })}
          />
          <Button
            variant="ghost"
            aria-label={`Hapus shift ${idx + 1}`}
            onClick={() => onChange(rows.filter((_, i) => i !== idx))}
          >
            Hapus
          </Button>
        </div>
      ))}
      <Button variant="outline" onClick={addRow}>
        + Tambah shift
      </Button>
    </div>
  );
}

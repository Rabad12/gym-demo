import type { ScheduleWindow } from "./booking";
import { scheduleProblem } from "./schedule-rules";
import { DAY_NAMES } from "./trainer-sessions";

export interface TrainerWindows {
  trainerId: string;
  fullName: string;
  schedules: ScheduleWindow[];
}

// Sheet rows from read-excel-file: text, numbers, Date (time cells) or empty.
// Expected columns: Trainer | Hari | Jam mulai | Jam selesai. A first row that is not a day is a header.
// Names match trainers case-insensitively. All or nothing: any bad row loads nothing.
export function parseScheduleSheet(
  rows: unknown[][],
  trainers: { id: string; fullName: string }[]
): { groups: TrainerWindows[]; errors: string[] } {
  const groups = new Map<string, TrainerWindows>();
  const errors: string[] = [];

  rows.forEach((row, i) => {
    if (row.every((c) => c === null || c === undefined || c === "")) return;
    const [nameCell, dayCell, startCell, endCell] = row;
    const line = `Baris ${i + 1}`;

    const dayOfWeek = DAY_NAMES.findIndex((n) => n.toLowerCase() === String(dayCell).trim().toLowerCase());
    if (dayOfWeek < 0) {
      if (i > 0) errors.push(`${line}: hari "${String(dayCell)}" tidak dikenali.`);
      return;
    }

    const name = String(nameCell ?? "").trim();
    const matches = trainers.filter((t) => t.fullName.trim().toLowerCase() === name.toLowerCase());
    if (!name) {
      errors.push(`${line}: nama trainer kosong.`);
      return;
    }
    if (matches.length === 0) {
      errors.push(`${line}: trainer "${name}" tidak ditemukan.`);
      return;
    }
    if (matches.length > 1) {
      errors.push(`${line}: nama "${name}" dipakai lebih dari satu trainer.`);
      return;
    }

    const startTime = toHHmm(startCell);
    const endTime = toHHmm(endCell);
    if (!startTime || !endTime) {
      errors.push(`${line}: jam mulai/selesai harus berformat HH:mm.`);
      return;
    }
    if (startTime >= endTime) {
      errors.push(`${line}: jam mulai harus lebih awal dari jam selesai.`);
      return;
    }

    const trainer = matches[0];
    const group = groups.get(trainer.id) ?? { trainerId: trainer.id, fullName: trainer.fullName, schedules: [] };
    group.schedules.push({ dayOfWeek, startTime, endTime });
    groups.set(trainer.id, group);
  });

  const result = [...groups.values()];
  for (const g of result) {
    const problem = scheduleProblem(g.schedules);
    if (problem) errors.push(`${g.fullName}: ${problem}`);
  }
  if (result.length === 0 && errors.length === 0) errors.push("Tidak ada baris jam kerja di file.");
  return errors.length > 0 ? { groups: [], errors } : { groups: result, errors };
}

function toHHmm(cell: unknown): string | null {
  let h: number;
  let m: number;
  if (cell instanceof Date) {
    // read-excel-file keeps a time-only cell's time of day in UTC.
    h = cell.getUTCHours();
    m = cell.getUTCMinutes();
  } else if (typeof cell === "number" && cell >= 0 && cell < 1) {
    // Excel stores a time as a fraction of one day.
    const mins = Math.round(cell * 1440);
    h = Math.floor(mins / 60);
    m = mins % 60;
  } else if (typeof cell === "string") {
    const match = /^(\d{1,2})[:.](\d{2})$/.exec(cell.trim());
    if (!match) return null;
    h = Number(match[1]);
    m = Number(match[2]);
  } else {
    return null;
  }
  if (h > 23 || m > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

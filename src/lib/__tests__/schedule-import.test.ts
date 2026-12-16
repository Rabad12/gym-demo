import { describe, expect, it } from "vitest";
import { parseScheduleSheet } from "../schedule-import";

const trainers = [
  { id: "t1", fullName: "Budi Santoso" },
  { id: "t2", fullName: "Sari" },
];

describe("parseScheduleSheet", () => {
  it("groups rows by trainer, skipping the header and matching names loosely", () => {
    const r = parseScheduleSheet(
      [
        ["Trainer", "Hari", "Jam mulai", "Jam selesai"],
        ["budi santoso", "Senin", "8:00", "17:00"],
        [" Sari ", "jumat", "09.30", "12:00"],
        ["Budi Santoso", "Selasa", "08:00", "12:00"],
      ],
      trainers
    );
    expect(r.errors).toEqual([]);
    expect(r.groups).toEqual([
      {
        trainerId: "t1",
        fullName: "Budi Santoso",
        schedules: [
          { dayOfWeek: 1, startTime: "08:00", endTime: "17:00" },
          { dayOfWeek: 2, startTime: "08:00", endTime: "12:00" },
        ],
      },
      { trainerId: "t2", fullName: "Sari", schedules: [{ dayOfWeek: 5, startTime: "09:30", endTime: "12:00" }] },
    ]);
  });

  it("reads Excel time cells as Date (UTC time of day) and as day fractions", () => {
    const r = parseScheduleSheet([["Sari", "Rabu", new Date("1899-12-30T13:00:00Z"), 0.75]], trainers);
    expect(r.errors).toEqual([]);
    expect(r.groups[0].schedules).toEqual([{ dayOfWeek: 3, startTime: "13:00", endTime: "18:00" }]);
  });

  it("loads nothing when any row is bad: unknown trainer, bad time, or ambiguous name", () => {
    const r = parseScheduleSheet(
      [
        ["Sari", "Senin", "08:00", "17:00"],
        ["Andi", "Selasa", "08:00", "17:00"],
        ["Sari", "Rabu", "25:00", "26:00"],
      ],
      trainers
    );
    expect(r.groups).toEqual([]);
    expect(r.errors).toEqual([
      'Baris 2: trainer "Andi" tidak ditemukan.',
      "Baris 3: jam mulai/selesai harus berformat HH:mm.",
    ]);

    const dup = parseScheduleSheet([["Sari", "Senin", "08:00", "17:00"]], [
      { id: "a", fullName: "Sari" },
      { id: "b", fullName: "sari" },
    ]);
    expect(dup.errors).toEqual(['Baris 1: nama "Sari" dipakai lebih dari satu trainer.']);
  });

  it("rejects overlapping windows for one trainer and names the trainer", () => {
    const r = parseScheduleSheet(
      [
        ["Budi Santoso", "Senin", "08:00", "12:00"],
        ["Budi Santoso", "Senin", "10:00", "14:00"],
      ],
      trainers
    );
    expect(r.groups).toEqual([]);
    expect(r.errors).toEqual(["Budi Santoso: Ada jam kerja yang tumpang tindih di hari yang sama."]);
  });

  it("reports an empty file", () => {
    expect(parseScheduleSheet([[], [null, null, null, null]], trainers).errors).toEqual([
      "Tidak ada baris jam kerja di file.",
    ]);
  });
});

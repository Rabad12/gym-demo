import { describe, expect, it } from "vitest";
import { groupTrainerSessions, type TrainerSession } from "../trainer-sessions";

// 10:00 WIB, Selasa 15 Des 2026
const now = new Date("2026-12-15T03:00:00Z");

const s = (
  id: string,
  startUtc: string,
  status: TrainerSession["status"] = "CONFIRMED"
): TrainerSession => ({
  id,
  memberName: id,
  sessionStart: startUtc,
  sessionEnd: new Date(new Date(startUtc).getTime() + 3_600_000).toISOString(),
  status,
  notes: null,
});

describe("groupTrainerSessions (WIB)", () => {
  it("lists today in time order and highlights the next unfinished one", () => {
    const g = groupTrainerSessions(
      [s("late", "2026-12-15T04:00:00Z"), s("early", "2026-12-15T01:00:00Z", "COMPLETED")],
      now
    );
    expect(g.today.map((x) => x.id)).toEqual(["early", "late"]);
    expect(g.highlightId).toBe("late");
  });

  it("puts 23:30 WIB sessions on their WIB date", () => {
    const g = groupTrainerSessions(
      [s("yesterday-2330", "2026-12-14T16:30:00Z"), s("today-2330", "2026-12-15T16:30:00Z")],
      now
    );
    expect(g.overdue.map((x) => x.id)).toEqual(["yesterday-2330"]);
    expect(g.today.map((x) => x.id)).toEqual(["today-2330"]);
  });

  it("groups the next 14 days by WIB date and drops anything later", () => {
    const g = groupTrainerSessions(
      [s("d29", "2026-12-29T02:00:00Z"), s("d30", "2026-12-30T02:00:00Z")],
      now
    );
    expect(g.upcoming).toEqual([{ date: "2026-12-29", sessions: [expect.objectContaining({ id: "d29" })] }]);
  });

  it("hides sessions completed on earlier days", () => {
    const g = groupTrainerSessions([s("done", "2026-12-14T02:00:00Z", "COMPLETED")], now);
    expect(g.today).toEqual([]);
    expect(g.overdue).toEqual([]);
    expect(g.upcoming).toEqual([]);
    expect(g.highlightId).toBeNull();
  });
});

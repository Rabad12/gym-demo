import { getTodayJakartaDateStr } from "./timezone";

export const DAY_NAMES = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"] as const;

export const SESSION_STATUS_LABEL: Record<"CONFIRMED" | "COMPLETED", string> = {
  CONFIRMED: "Terjadwal",
  COMPLETED: "Selesai",
};

export interface TrainerSession {
  id: string;
  memberName: string;
  sessionStart: string;
  sessionEnd: string;
  status: "CONFIRMED" | "COMPLETED";
  notes: string | null;
}

export interface GroupedSessions {
  today: TrainerSession[];
  overdue: TrainerSession[];
  upcoming: { date: string; sessions: TrainerSession[] }[];
  highlightId: string | null;
}

const UPCOMING_DAYS = 7;

export function groupTrainerSessions(sessions: TrainerSession[], now: Date): GroupedSessions {
  const todayStr = getTodayJakartaDateStr(now);
  // WIB has no DST, so whole days can be added in milliseconds.
  const lastUpcoming = getTodayJakartaDateStr(new Date(now.getTime() + UPCOMING_DAYS * 86_400_000));
  const sorted = [...sessions].sort((a, b) => a.sessionStart.localeCompare(b.sessionStart));

  const today: TrainerSession[] = [];
  const overdue: TrainerSession[] = [];
  const upcoming: GroupedSessions["upcoming"] = [];

  for (const session of sorted) {
    const date = getTodayJakartaDateStr(new Date(session.sessionStart));
    if (date === todayStr) {
      today.push(session);
    } else if (session.status !== "CONFIRMED") {
      continue;
    } else if (date < todayStr) {
      overdue.push(session);
    } else if (date <= lastUpcoming) {
      const group = upcoming.at(-1);
      if (group?.date === date) group.sessions.push(session);
      else upcoming.push({ date, sessions: [session] });
    }
  }

  const nowIso = now.toISOString();
  const highlightId =
    today.find((x) => x.status === "CONFIRMED" && x.sessionEnd > nowIso)?.id ?? null;

  return { today, overdue, upcoming, highlightId };
}

import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Card } from "@/components/ui/primitives";
import { getMonthCells } from "@/lib/timezone";

const WEEKDAYS = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];

export function AttendanceCalendar({
  month,
  today,
  visitedDays,
  prevMonth,
  nextMonth,
}: {
  month: string; // "YYYY-MM" in WIB
  today: number | null; // null when not showing the current month
  visitedDays: number[];
  prevMonth: string | null; // null disables the arrow
  nextMonth: string | null;
}) {
  const visited = new Set(visitedDays);
  const cells = getMonthCells(month);
  const weeks: (number | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));

  const [year, mon] = month.split("-").map(Number);
  const monthLabel = new Intl.DateTimeFormat("id-ID", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, mon - 1, 1)));

  return (
    <Card>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold text-slate-900">Kalender Kehadiran</h2>
        <p className="text-sm text-slate-600">
          Hadir <span className="font-bold text-emerald-700">{visited.size}</span> kali{" "}
          {today !== null ? "bulan ini" : `di ${monthLabel}`}
        </p>
      </div>

      <div className="mt-4 flex items-center justify-between">
        <MonthArrow target={prevMonth} label="Bulan sebelumnya">
          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
        </MonthArrow>
        <p className="text-sm font-semibold capitalize text-slate-700" aria-live="polite">
          {monthLabel}
        </p>
        <MonthArrow target={nextMonth} label="Bulan berikutnya">
          <ChevronRight className="h-5 w-5" aria-hidden="true" />
        </MonthArrow>
      </div>

      <table className="mt-2 w-full table-fixed text-center text-sm">
        <caption className="sr-only">Kalender kehadiran {monthLabel}</caption>
        <thead>
          <tr>
            {WEEKDAYS.map((d) => (
              <th key={d} scope="col" className="pb-2 text-xs font-semibold text-slate-500">
                {d}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week, w) => (
            <tr key={w}>
              {week.map((day, i) => (
                <td key={i} className="p-1">
                  {day && (
                    <span
                      className={`mx-auto flex h-9 w-9 items-center justify-center rounded-full ${
                        visited.has(day)
                          ? "bg-emerald-600 font-bold text-white"
                          : "text-slate-700"
                      } ${day === today ? "ring-2 ring-slate-900 ring-offset-1" : ""}`}
                    >
                      {day}
                      {visited.has(day) && <span className="sr-only">, hadir</span>}
                      {day === today && <span className="sr-only">, hari ini</span>}
                    </span>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

function MonthArrow({
  target,
  label,
  children,
}: {
  target: string | null;
  label: string;
  children: React.ReactNode;
}) {
  const base = "flex h-9 w-9 items-center justify-center rounded-full";
  if (!target) {
    return (
      <span aria-disabled="true" aria-label={label} className={`${base} text-slate-300`}>
        {children}
      </span>
    );
  }
  return (
    <Link
      href={`/dashboard?bulan=${target}`}
      scroll={false}
      aria-label={label}
      className={`${base} text-slate-700 hover:bg-slate-100`}
    >
      {children}
    </Link>
  );
}

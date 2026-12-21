import { fitsWeeklySchedule, type ScheduleWindow } from "./booking";
import { ClientError } from "./errors";
import { prisma } from "./prisma";
import { formatJakartaDateTime } from "./timezone";

const LISTED_SESSIONS = 5;

/**
 * Refuses new weekly hours that would leave a confirmed or held session outside them.
 * Cancelled, expired-hold and past sessions are not checked.
 */
export async function assertBookingsFitSchedules(
  schedulesByTrainer: Map<string, ScheduleWindow[]>,
  now: Date = new Date()
): Promise<void> {
  const bookings = await prisma.trainerBooking.findMany({
    where: {
      trainerId: { in: [...schedulesByTrainer.keys()] },
      sessionEnd: { gte: now },
      OR: [{ status: "CONFIRMED" }, { status: "PENDING_PAYMENT", holdExpiresAt: { gt: now } }],
    },
    select: {
      trainerId: true,
      sessionStart: true,
      sessionEnd: true,
      member: { select: { fullName: true } },
    },
    orderBy: { sessionStart: "asc" },
  });

  const stranded = bookings.filter(
    (b) => !fitsWeeklySchedule(b.sessionStart, b.sessionEnd, schedulesByTrainer.get(b.trainerId) ?? [])
  );
  if (stranded.length === 0) return;

  const listed = stranded
    .slice(0, LISTED_SESSIONS)
    .map((b) => `${b.member.fullName} ${formatJakartaDateTime(b.sessionStart)}`)
    .join(", ");
  const more =
    stranded.length > LISTED_SESSIONS ? ` dan ${stranded.length - LISTED_SESSIONS} lainnya` : "";
  throw new ClientError(
    `Jam kerja tidak bisa disimpan. Sesi ini masih terjadwal di luar jam baru: ${listed}${more}. Batalkan atau pindahkan sesi itu dulu.`,
    409
  );
}

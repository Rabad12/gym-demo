import { prisma } from "./prisma";
import { startOfJakartaDay } from "./timezone";

// Rule: a member gets one GRANTED check-in per WIB calendar day.
export function findTodayCheckIn(userId: string, now: Date = new Date()) {
  return prisma.attendance.findFirst({
    where: {
      userId,
      status: "GRANTED",
      // lte now: future-dated (demo) rows must not close today's QR.
      checkInTime: { gte: startOfJakartaDay(now), lte: now },
    },
    select: { checkInTime: true },
  });
}

import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-response";
import { computeAvailableTrainerSlots } from "@/lib/booking";
import { prisma } from "@/lib/prisma";
import { parseJakartaDateTime } from "@/lib/timezone";

const dateQuerySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Parameter date wajib berformat YYYY-MM-DD");

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { searchParams } = new URL(req.url);
    const dateStr = dateQuerySchema.parse(searchParams.get("date"));

    const trainer = await prisma.trainerProfile.findUnique({
      where: { id },
      include: { schedules: true },
    });

    if (!trainer || !trainer.isAvailable) {
      return NextResponse.json(
        { error: "Trainer tidak ditemukan atau sedang tidak aktif." },
        { status: 404 }
      );
    }

    const dayStart = parseJakartaDateTime(dateStr, "00:00");
    const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000); // WIB has no DST, so a day is 24h

    const [timeOffs, bookings] = await Promise.all([
      prisma.trainerTimeOff.findMany({
        where: {
          trainerId: trainer.id,
          startAt: { lt: dayEnd },
          endAt: { gt: dayStart },
        },
      }),
      prisma.trainerBooking.findMany({
        where: {
          trainerId: trainer.id,
          status: { in: ["PENDING_PAYMENT", "CONFIRMED"] },
          sessionStart: { lt: dayEnd },
          sessionEnd: { gt: dayStart },
        },
      }),
    ]);

    const slots = computeAvailableTrainerSlots({
      dateStr,
      schedules: trainer.schedules,
      timeOffs: timeOffs.map((t) => ({ start: t.startAt, end: t.endAt })),
      bookings: bookings.map((b) => ({
        start: b.sessionStart,
        end: b.sessionEnd,
        status: b.status,
        holdExpiresAt: b.holdExpiresAt,
      })),
    });

    return NextResponse.json({
      trainerId: trainer.id,
      date: dateStr,
      timezone: "Asia/Jakarta",
      slots,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

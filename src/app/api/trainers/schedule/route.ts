import { Role } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-response";
import { ClientError } from "@/lib/errors";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { formatJakartaDateTime } from "@/lib/timezone";

const scheduleSchema = z.object({
  trainerId: z.string().uuid(),
  schedules: z.array(
    z.object({
      dayOfWeek: z.number().int().min(0).max(6),
      startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
      endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    })
  ),
});

const timeOffSchema = z.object({
  trainerId: z.string().uuid(),
  startAt: z.string().datetime(),
  endAt: z.string().datetime(),
  reason: z.string().max(300).optional(),
});

class NotFoundError extends Error {}

// Schedules and time off are set by the manager (ADMIN); trainers only read them.
async function requireTrainerProfile(trainerId: string): Promise<string> {
  const profile = await prisma.trainerProfile.findUnique({ where: { id: trainerId } });
  if (!profile) {
    throw new NotFoundError("Profil trainer tidak ditemukan.");
  }
  return profile.id;
}

export async function PUT(req: Request) {
  try {
    await requireRole([Role.ADMIN]);
    const body = scheduleSchema.parse(await req.json());
    const trainerId = await requireTrainerProfile(body.trainerId);

    for (const s of body.schedules) {
      if (s.startTime >= s.endTime) {
        return NextResponse.json(
          { error: "startTime harus lebih awal dari endTime." },
          { status: 400 }
        );
      }
    }

    // "HH:mm" strings compare correctly as text.
    const overlaps = body.schedules.some((a, i) =>
      body.schedules.some(
        (b, j) =>
          i < j &&
          a.dayOfWeek === b.dayOfWeek &&
          a.startTime < b.endTime &&
          b.startTime < a.endTime
      )
    );
    if (overlaps) {
      return NextResponse.json(
        { error: "Ada jam kerja yang tumpang tindih di hari yang sama." },
        { status: 400 }
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.trainerSchedule.deleteMany({ where: { trainerId } });
      if (body.schedules.length > 0) {
        await tx.trainerSchedule.createMany({
          data: body.schedules.map((s) => ({
            trainerId,
            dayOfWeek: s.dayOfWeek,
            startTime: s.startTime,
            endTime: s.endTime,
          })),
        });
      }
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof NotFoundError) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    await requireRole([Role.ADMIN]);
    const body = timeOffSchema.parse(await req.json());
    const trainerId = await requireTrainerProfile(body.trainerId);

    const startAt = new Date(body.startAt);
    const endAt = new Date(body.endAt);
    if (endAt <= startAt) {
      return NextResponse.json(
        { error: "endAt harus setelah startAt." },
        { status: 400 }
      );
    }

    // A held slot can still be paid and confirmed, so it blocks time off too.
    const clashes = await prisma.trainerBooking.findMany({
      where: {
        trainerId,
        sessionStart: { lt: endAt },
        sessionEnd: { gt: startAt },
        OR: [
          { status: "CONFIRMED" },
          { status: "PENDING_PAYMENT", holdExpiresAt: { gt: new Date() } },
        ],
      },
      select: { sessionStart: true, member: { select: { fullName: true } } },
      orderBy: { sessionStart: "asc" },
      take: 5,
    });
    if (clashes.length > 0) {
      const list = clashes
        .map((b) => `${b.member.fullName} ${formatJakartaDateTime(b.sessionStart)}`)
        .join(", ");
      return NextResponse.json(
        { error: `Cuti bertabrakan dengan sesi: ${list}. Selesaikan sesi itu dulu.` },
        { status: 409 }
      );
    }

    const timeOff = await prisma.trainerTimeOff.create({
      data: {
        trainerId,
        startAt,
        endAt,
        reason: body.reason?.trim() || null,
      },
    });

    return NextResponse.json({ timeOff }, { status: 201 });
  } catch (err) {
    if (err instanceof NotFoundError) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    return handleApiError(err);
  }
}

const timeOffIdSchema = z.string().uuid();

export async function DELETE(req: Request) {
  try {
    await requireRole([Role.ADMIN]);
    const id = timeOffIdSchema.parse(new URL(req.url).searchParams.get("timeOffId"));
    const existing = await prisma.trainerTimeOff.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Cuti tidak ditemukan." }, { status: 404 });
    }
    await prisma.trainerTimeOff.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}

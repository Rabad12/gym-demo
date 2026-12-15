import { Role } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-response";
import { ClientError } from "@/lib/errors";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const scheduleSchema = z.object({
  trainerId: z.string().uuid().optional(),
  schedules: z.array(
    z.object({
      dayOfWeek: z.number().int().min(0).max(6),
      startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
      endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    })
  ),
});

const timeOffSchema = z.object({
  trainerId: z.string().uuid().optional(),
  startAt: z.string().datetime(),
  endAt: z.string().datetime(),
  reason: z.string().max(300).optional(),
});

async function resolveTrainerProfileId(
  actorId: string,
  actorRole: Role,
  requestedTrainerId?: string
): Promise<string> {
  if (actorRole === Role.ADMIN && requestedTrainerId) {
    return requestedTrainerId;
  }
  const profile = await prisma.trainerProfile.findUnique({
    where: { userId: actorId },
  });
  if (!profile) {
    throw new ClientError("Profil trainer tidak ditemukan untuk akun ini.");
  }
  return profile.id;
}

export async function PUT(req: Request) {
  try {
    const actor = await requireRole([Role.TRAINER, Role.ADMIN]);
    const body = scheduleSchema.parse(await req.json());
    const trainerId = await resolveTrainerProfileId(
      actor.id,
      actor.role,
      body.trainerId
    );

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
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const actor = await requireRole([Role.TRAINER, Role.ADMIN]);
    const body = timeOffSchema.parse(await req.json());
    const trainerId = await resolveTrainerProfileId(
      actor.id,
      actor.role,
      body.trainerId
    );

    const startAt = new Date(body.startAt);
    const endAt = new Date(body.endAt);
    if (endAt <= startAt) {
      return NextResponse.json(
        { error: "endAt harus setelah startAt." },
        { status: 400 }
      );
    }

    // Jangan diam-diam membatalkan atau melewati booking yang sudah ada di jam cuti.
    const clash = await prisma.trainerBooking.count({
      where: {
        trainerId,
        sessionStart: { lt: endAt },
        sessionEnd: { gt: startAt },
        OR: [
          { status: "CONFIRMED" },
          { status: "PENDING_PAYMENT", holdExpiresAt: { gt: new Date() } },
        ],
      },
    });
    if (clash > 0) {
      return NextResponse.json(
        { error: `Ada ${clash} booking aktif di jam cuti tersebut. Batalkan atau pindahkan dulu.` },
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
    return handleApiError(err);
  }
}

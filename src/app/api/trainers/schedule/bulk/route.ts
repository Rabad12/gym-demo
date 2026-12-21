import { Role } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-response";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { assertBookingsFitSchedules } from "@/lib/schedule-guard";
import { scheduleProblem } from "@/lib/schedule-rules";

const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

const bulkSchema = z.object({
  trainers: z
    .array(
      z.object({
        trainerId: z.string().uuid(),
        schedules: z.array(
          z.object({
            dayOfWeek: z.number().int().min(0).max(6),
            startTime: timeSchema,
            endTime: timeSchema,
          })
        ),
      })
    )
    .min(1)
    .max(200),
});

// Saves several trainers' weekly hours in one request: all of them, or none.
// Trainers not listed keep their hours.
export async function PUT(req: Request) {
  try {
    await requireRole([Role.ADMIN]);
    const { trainers } = bulkSchema.parse(await req.json());
    const ids = trainers.map((t) => t.trainerId);

    if (new Set(ids).size !== ids.length) {
      return NextResponse.json({ error: "Satu trainer hanya boleh muncul sekali." }, { status: 400 });
    }
    for (const t of trainers) {
      const problem = scheduleProblem(t.schedules);
      if (problem) {
        return NextResponse.json({ error: problem }, { status: 400 });
      }
    }

    const found = await prisma.trainerProfile.findMany({ where: { id: { in: ids } }, select: { id: true } });
    if (found.length !== ids.length) {
      return NextResponse.json({ error: "Ada trainer yang tidak ditemukan." }, { status: 404 });
    }
    await assertBookingsFitSchedules(new Map(trainers.map((t) => [t.trainerId, t.schedules])));

    await prisma.$transaction(async (tx) => {
      await tx.trainerSchedule.deleteMany({ where: { trainerId: { in: ids } } });
      const data = trainers.flatMap((t) =>
        t.schedules.map((s) => ({
          trainerId: t.trainerId,
          dayOfWeek: s.dayOfWeek,
          startTime: s.startTime,
          endTime: s.endTime,
        }))
      );
      if (data.length > 0) {
        await tx.trainerSchedule.createMany({ data });
      }
    });

    return NextResponse.json({ ok: true, trainers: ids.length });
  } catch (err) {
    return handleApiError(err);
  }
}

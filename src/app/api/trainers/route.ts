import { Role } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-response";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const upsertTrainerSchema = z.object({
  userId: z.string().uuid(),
  specialization: z.string().min(2).max(150),
  bio: z.string().max(1500).optional().nullable(),
  hourlyRate: z.coerce.number().positive(),
  photoUrl: z.string().url().optional().nullable(),
  isAvailable: z.boolean().optional().default(true),
});

export async function POST(req: Request) {
  try {
    await requireRole([Role.ADMIN]);
    const body = upsertTrainerSchema.parse(await req.json());

    const target = await prisma.user.findUnique({
      where: { id: body.userId },
      select: { role: true },
    });
    if (!target) {
      return NextResponse.json({ error: "User tidak ditemukan." }, { status: 404 });
    }
    // Making an admin a trainer would overwrite the ADMIN role and could lock everyone out.
    if (target.role === Role.ADMIN) {
      return NextResponse.json(
        { error: "Akun admin tidak bisa dijadikan trainer." },
        { status: 400 }
      );
    }

    const profile = await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: body.userId },
        data: { role: Role.TRAINER },
      });

      return tx.trainerProfile.upsert({
        where: { userId: body.userId },
        update: {
          specialization: body.specialization.trim(),
          bio: body.bio?.trim() || null,
          hourlyRate: body.hourlyRate,
          photoUrl: body.photoUrl ?? null,
          isAvailable: body.isAvailable,
        },
        create: {
          userId: body.userId,
          specialization: body.specialization.trim(),
          bio: body.bio?.trim() || null,
          hourlyRate: body.hourlyRate,
          photoUrl: body.photoUrl ?? null,
          isAvailable: body.isAvailable,
        },
      });
    });

    return NextResponse.json({ trainer: profile }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

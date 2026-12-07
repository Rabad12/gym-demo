import { Role } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-response";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const updateRoleSchema = z.object({
  userId: z.string().uuid(),
  role: z.enum(["MEMBER", "TRAINER", "ADMIN"]),
});

export async function GET() {
  try {
    await requireRole([Role.ADMIN]);
    const users = await prisma.user.findMany({
      where: { deletedAt: null },
      include: {
        memberships: {
          where: { status: "ACTIVE" },
          orderBy: { endDate: "desc" },
          take: 1,
        },
        trainerProfile: true,
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
    return NextResponse.json({ users });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: Request) {
  try {
    await requireRole([Role.ADMIN]);
    const body = updateRoleSchema.parse(await req.json());

    const user = await prisma.user.update({
      where: { id: body.userId },
      data: { role: body.role },
    });

    return NextResponse.json({ user });
  } catch (err) {
    return handleApiError(err);
  }
}

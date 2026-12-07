import { Role } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-response";
import { getCurrentUser, requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const createPlanSchema = z.object({
  name: z.string().min(2).max(100),
  description: z.string().max(1000).optional().nullable(),
  price: z.coerce.number().positive(),
  durationDays: z.coerce.number().int().positive(),
  isActive: z.boolean().optional().default(true),
});

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const includeInactive = searchParams.get("all") === "true";

    if (includeInactive) {
      const user = await getCurrentUser();
      if (user?.role === Role.ADMIN) {
        const plans = await prisma.membershipPlan.findMany({
          orderBy: { price: "asc" },
        });
        return NextResponse.json({ plans });
      }
    }

    const plans = await prisma.membershipPlan.findMany({
      where: { isActive: true },
      orderBy: { price: "asc" },
    });
    return NextResponse.json({ plans });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    await requireRole([Role.ADMIN]);
    const body = createPlanSchema.parse(await req.json());

    const plan = await prisma.membershipPlan.create({
      data: {
        name: body.name.trim(),
        description: body.description?.trim() || null,
        price: body.price,
        durationDays: body.durationDays,
        isActive: body.isActive,
      },
    });

    return NextResponse.json({ plan }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

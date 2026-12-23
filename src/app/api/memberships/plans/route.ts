import { Role } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-response";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const createPlanSchema = z.object({
  name: z.string().min(2).max(100),
  description: z.string().max(1000).optional().nullable(),
  price: z.coerce.number().int("Harga harus rupiah bulat, tanpa desimal.").positive(),
  durationDays: z.coerce.number().int().positive(),
  isActive: z.boolean().optional().default(true),
});

export async function POST(req: Request) {
  try {
    const admin = await requireRole([Role.ADMIN]);
    const body = createPlanSchema.parse(await req.json());

    const data = {
      name: body.name.trim(),
      description: body.description?.trim() || null,
      price: body.price,
      durationDays: body.durationDays,
      isActive: body.isActive,
    };
    const plan = await prisma.$transaction(async (tx) => {
      const created = await tx.membershipPlan.create({ data });
      await tx.adminAuditLog.create({
        data: { adminId: admin.id, action: "PLAN_CREATE", targetId: created.id, details: data },
      });
      return created;
    });

    return NextResponse.json({ plan }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

import { Role } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-response";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const updatePlanSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  description: z.string().max(1000).optional().nullable(),
  price: z.coerce.number().int("Harga harus rupiah bulat, tanpa desimal.").positive().optional(),
  durationDays: z.coerce.number().int().positive().optional(),
  isActive: z.boolean().optional(),
  isPopular: z.boolean().optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireRole([Role.ADMIN]);
    const { id } = await context.params;
    const body = updatePlanSchema.parse(await req.json());

    if (body.isPopular) {
      const target = await prisma.membershipPlan.findUnique({ where: { id }, select: { isActive: true } });
      if (target && !target.isActive) {
        return NextResponse.json({ error: "Paket nonaktif tidak bisa dijadikan populer." }, { status: 400 });
      }
    }

    const data = {
        ...(body.name !== undefined ? { name: body.name.trim() } : {}),
        ...(body.description !== undefined
          ? { description: body.description?.trim() || null }
          : {}),
        ...(body.price !== undefined ? { price: body.price } : {}),
        ...(body.durationDays !== undefined
          ? { durationDays: body.durationDays }
          : {}),
        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
        ...(body.isPopular !== undefined ? { isPopular: body.isPopular } : {}),
        ...(body.isActive === false ? { isPopular: false } : {}),
    };

    const plan = await prisma.$transaction(async (tx) => {
      // Hanya satu paket yang boleh populer: lepas yang lama dalam transaksi yang sama.
      if (body.isPopular) {
        await tx.membershipPlan.updateMany({
          where: { isPopular: true, NOT: { id } },
          data: { isPopular: false },
        });
      }
      const updated = await tx.membershipPlan.update({ where: { id }, data });
      await tx.adminAuditLog.create({
        data: { adminId: admin.id, action: "PLAN_UPDATE", targetId: id, details: data },
      });
      return updated;
    });

    return NextResponse.json({ plan });
  } catch (err) {
    return handleApiError(err);
  }
}

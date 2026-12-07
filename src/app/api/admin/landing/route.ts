import { Role } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-response";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const landingSchema = z.object({
  sectionKey: z.string().min(2).max(80),
  title: z.string().min(2).max(200),
  subtitle: z.string().max(1000).optional().nullable(),
  imageUrl: z.string().url().optional().nullable().or(z.literal("")),
  isPublished: z.boolean().default(true),
});

export async function GET() {
  try {
    await requireRole([Role.ADMIN]);
    const contents = await prisma.landingContent.findMany({
      orderBy: { sectionKey: "asc" },
    });
    return NextResponse.json({ contents });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PUT(req: Request) {
  try {
    await requireRole([Role.ADMIN]);
    const body = landingSchema.parse(await req.json());

    const content = await prisma.landingContent.upsert({
      where: { sectionKey: body.sectionKey.trim() },
      update: {
        title: body.title.trim(),
        subtitle: body.subtitle?.trim() || null,
        imageUrl: body.imageUrl ? body.imageUrl.trim() : null,
        isPublished: body.isPublished,
      },
      create: {
        sectionKey: body.sectionKey.trim(),
        title: body.title.trim(),
        subtitle: body.subtitle?.trim() || null,
        imageUrl: body.imageUrl ? body.imageUrl.trim() : null,
        isPublished: body.isPublished,
      },
    });

    return NextResponse.json({ content });
  } catch (err) {
    return handleApiError(err);
  }
}

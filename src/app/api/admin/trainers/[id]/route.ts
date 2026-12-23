import { Role } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-response";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { deletedEmail, removeSupabaseLogin } from "@/lib/account";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { MAX_PHOTO_BYTES, PHOTO_BUCKET, PHOTO_EXTENSIONS } from "@/lib/trainer-photo";

const updateTrainerSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  specialization: z.string().trim().min(2).max(150),
  bio: z.string().trim().max(1500).optional(),
  hourlyRate: z.coerce.number().int("Tarif harus rupiah bulat, tanpa desimal.").positive(),
});

type Params = { params: Promise<{ id: string }> };

// Edit trainer: nama, spesialisasi, tarif, bio, status aktif, dan foto (opsional).
export async function PATCH(req: Request, { params }: Params) {
  try {
    const actor = await requireRole([Role.ADMIN]);
    const { id } = await params;

    const profile = await prisma.trainerProfile.findUnique({
      where: { id },
      include: { user: { select: { id: true, deletedAt: true, email: true } } },
    });
    if (!profile || profile.user.deletedAt) {
      return NextResponse.json({ error: "Trainer tidak ditemukan." }, { status: 404 });
    }

    const form = await req.formData();
    const body = updateTrainerSchema.parse({
      fullName: form.get("fullName"),
      specialization: form.get("specialization"),
      bio: form.get("bio") || undefined,
      hourlyRate: form.get("hourlyRate"),
    });
    const isAvailable = form.get("isAvailable") === "on";

    // Foto baru bersifat opsional saat edit; kosong berarti foto lama dipertahankan.
    let newPhotoPath: string | null = null;
    let newPhotoUrl: string | null = null;
    const photo = form.get("photo");
    const admin = createSupabaseAdminClient();

    if (photo instanceof File && photo.size > 0) {
      const ext = PHOTO_EXTENSIONS[photo.type];
      if (!ext) {
        return NextResponse.json(
          { error: "Format foto harus JPG, PNG, atau WebP." },
          { status: 400 }
        );
      }
      if (photo.size > MAX_PHOTO_BYTES) {
        return NextResponse.json({ error: "Ukuran foto maksimal 2 MB." }, { status: 400 });
      }

      newPhotoPath = `${profile.user.id}-${Date.now()}.${ext}`;
      const { error: uploadError } = await admin.storage
        .from(PHOTO_BUCKET)
        .upload(newPhotoPath, photo, { contentType: photo.type });
      if (uploadError) {
        return NextResponse.json(
          { error: `Gagal mengunggah foto: ${uploadError.message}` },
          { status: 500 }
        );
      }
      newPhotoUrl = admin.storage.from(PHOTO_BUCKET).getPublicUrl(newPhotoPath).data.publicUrl;
    }

    try {
      await prisma.$transaction(async (tx) => {
        await tx.user.update({
          where: { id: profile.user.id },
          data: { fullName: body.fullName },
        });
        await tx.trainerProfile.update({
          where: { id },
          data: {
            specialization: body.specialization,
            bio: body.bio || null,
            hourlyRate: body.hourlyRate,
            isAvailable,
            ...(newPhotoUrl ? { photoUrl: newPhotoUrl } : {}),
          },
        });
        await tx.adminAuditLog.create({
          data: {
            adminId: actor.id,
            action: "TRAINER_UPDATE",
            targetId: profile.user.id,
            details: { fullName: body.fullName, hourlyRate: body.hourlyRate, isAvailable },
          },
        });
      });
    } catch (err) {
      if (newPhotoPath) await admin.storage.from(PHOTO_BUCKET).remove([newPhotoPath]);
      throw err;
    }

    // Hapus foto lama dari storage setelah update DB berhasil.
    if (newPhotoUrl && profile.photoUrl) {
      const marker = `/${PHOTO_BUCKET}/`;
      const idx = profile.photoUrl.indexOf(marker);
      if (idx >= 0) {
        await admin.storage
          .from(PHOTO_BUCKET)
          .remove([profile.photoUrl.slice(idx + marker.length)]);
      }
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}

// Hapus trainer = nonaktifkan akun (soft delete). Riwayat booking tetap aman.
export async function DELETE(_req: Request, { params }: Params) {
  try {
    const actor = await requireRole([Role.ADMIN]);
    const { id } = await params;

    const profile = await prisma.trainerProfile.findUnique({
      where: { id },
      include: { user: { select: { id: true, deletedAt: true } } },
    });
    if (!profile || profile.user.deletedAt) {
      return NextResponse.json({ error: "Trainer tidak ditemukan." }, { status: 404 });
    }

    const now = new Date();
    const activeBookings = await prisma.trainerBooking.count({
      where: {
        trainerId: id,
        sessionEnd: { gte: now },
        OR: [
          { status: "CONFIRMED" },
          { status: "PENDING_PAYMENT", holdExpiresAt: { gt: now } },
        ],
      },
    });
    if (activeBookings > 0) {
      return NextResponse.json(
        {
          error: `Trainer masih punya ${activeBookings} booking aktif. Selesaikan atau batalkan booking tersebut dulu.`,
        },
        { status: 409 }
      );
    }

    await removeSupabaseLogin(profile.user.id);
    await prisma.$transaction([
      prisma.user.update({
        where: { id: profile.user.id },
        data: { deletedAt: new Date(), email: deletedEmail(profile.user.id) },
      }),
      prisma.trainerProfile.update({
        where: { id },
        data: { isAvailable: false },
      }),
      prisma.adminAuditLog.create({
        data: { adminId: actor.id, action: "TRAINER_DELETE", targetId: profile.user.id },
      }),
    ]);

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}

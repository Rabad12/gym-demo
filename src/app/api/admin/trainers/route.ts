import { Role } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-response";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { MAX_PHOTO_BYTES, PHOTO_BUCKET, PHOTO_EXTENSIONS } from "@/lib/trainer-photo";
import { parseSchedulesField } from "@/lib/trainer-schedule";

const createTrainerSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8, "Password minimal 8 karakter.").max(72),
  specialization: z.string().trim().min(2).max(150),
  bio: z.string().trim().max(1500).optional(),
  hourlyRate: z.coerce.number().int("Tarif harus rupiah bulat, tanpa desimal.").positive(),
});

// Admin membuat akun trainer: akun Supabase Auth + foto + profil trainer.
// Semua langkah dirollback jika ada yang gagal agar tidak tersisa akun yatim.
export async function POST(req: Request) {
  try {
    const actor = await requireRole([Role.ADMIN]);

    const form = await req.formData();
    const body = createTrainerSchema.parse({
      fullName: form.get("fullName"),
      email: form.get("email"),
      password: form.get("password"),
      specialization: form.get("specialization"),
      bio: form.get("bio") || undefined,
      hourlyRate: form.get("hourlyRate"),
    });
    const schedules = parseSchedulesField(form.get("schedules"));

    const photo = form.get("photo");
    if (!(photo instanceof File) || photo.size === 0) {
      return NextResponse.json({ error: "Foto trainer wajib diunggah." }, { status: 400 });
    }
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

    const admin = createSupabaseAdminClient();
    const { data: created, error: createError } =
      await admin.auth.admin.createUser({
        email: body.email,
        password: body.password,
        email_confirm: true,
        user_metadata: { full_name: body.fullName },
      });

    if (createError || !created.user) {
      const alreadyExists = /already been registered/i.test(createError?.message ?? "");
      return NextResponse.json(
        {
          error: alreadyExists
            ? "Email ini sudah terdaftar."
            : createError?.message ?? "Gagal membuat akun trainer.",
        },
        { status: alreadyExists ? 409 : 400 }
      );
    }

    const userId = created.user.id;
    const photoPath = `${userId}.${ext}`;

    const uploadPhoto = () =>
      admin.storage.from(PHOTO_BUCKET).upload(photoPath, photo, { contentType: photo.type, upsert: true });
    let { error: uploadError } = await uploadPhoto();
    // Only the first upload to a missing bucket creates it; any other bucket error is a real failure.
    if (uploadError && /bucket not found/i.test(uploadError.message)) {
      const { error: bucketError } = await admin.storage.createBucket(PHOTO_BUCKET, { public: true });
      if (bucketError && !/already exists/i.test(bucketError.message)) uploadError = bucketError;
      else ({ error: uploadError } = await uploadPhoto());
    }
    if (uploadError) {
      await admin.auth.admin.deleteUser(userId);
      return NextResponse.json(
        { error: `Gagal mengunggah foto: ${uploadError.message}` },
        { status: 500 }
      );
    }

    const { data: publicUrl } = admin.storage
      .from(PHOTO_BUCKET)
      .getPublicUrl(photoPath);

    try {
      const trainer = await prisma.$transaction(async (tx) => {
        await tx.user.create({
          data: {
            id: userId,
            email: body.email,
            fullName: body.fullName,
            role: Role.TRAINER,
          },
        });
        await tx.adminAuditLog.create({
          data: {
            adminId: actor.id,
            action: "TRAINER_CREATE",
            targetId: userId,
            details: { email: body.email, fullName: body.fullName, hourlyRate: body.hourlyRate },
          },
        });
        return tx.trainerProfile.create({
          data: {
            userId,
            specialization: body.specialization,
            bio: body.bio || null,
            hourlyRate: body.hourlyRate,
            photoUrl: publicUrl.publicUrl,
            isAvailable: true,
            schedules: { create: schedules },
          },
        });
      });

      return NextResponse.json({ trainer }, { status: 201 });
    } catch (err) {
      await admin.storage.from(PHOTO_BUCKET).remove([photoPath]);
      await admin.auth.admin.deleteUser(userId);
      throw err;
    }
  } catch (err) {
    return handleApiError(err);
  }
}

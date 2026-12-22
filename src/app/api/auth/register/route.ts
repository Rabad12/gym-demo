import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-response";
import { syncSupabaseUserToDb } from "@/lib/auth";
import { releaseDeletedEmail } from "@/lib/account";
import { clientIp, rateLimited } from "@/lib/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const registerSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8, "Kata sandi minimal 8 karakter.").max(72),
  phoneNumber: z.string().trim().max(30).optional().nullable(),
});

export async function POST(req: Request) {
  try {
    // Open to anyone and it creates accounts, so one address gets a few tries per 10 minutes.
    if (rateLimited(`register:${clientIp(req)}`, 5, 10 * 60_000)) {
      return NextResponse.json(
        { error: "Terlalu banyak percobaan daftar. Coba lagi 10 menit lagi." },
        { status: 429 }
      );
    }
    const body = registerSchema.parse(await req.json());

    const admin = createSupabaseAdminClient();
    const newAccount = {
      email: body.email,
      password: body.password,
      // Registrasi tanpa verifikasi email: akun langsung aktif.
      email_confirm: true,
      user_metadata: {
        full_name: body.fullName,
        phone_number: body.phoneNumber ?? null,
      },
    };
    let { data: created, error: createError } = await admin.auth.admin.createUser(newAccount);
    // Akun lama yang sudah dihapus masih memakai email ini: lepas dulu, lalu coba sekali lagi.
    if (createError && /already been registered/i.test(createError.message) && (await releaseDeletedEmail(body.email))) {
      ({ data: created, error: createError } = await admin.auth.admin.createUser(newAccount));
    }

    if (createError) {
      const alreadyExists = /already been registered/i.test(
        createError.message
      );
      return NextResponse.json(
        {
          error: alreadyExists
            ? "Email ini sudah terdaftar. Silakan masuk."
            : createError.message,
        },
        { status: alreadyExists ? 409 : 400 }
      );
    }

    if (!created.user?.email) {
      return NextResponse.json(
        { error: "Gagal membuat akun. Silakan coba lagi." },
        { status: 500 }
      );
    }

    // Buat sesi login dan simpan cookie auth agar user langsung masuk.
    const supabase = await createSupabaseServerClient();
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: body.email,
      password: body.password,
    });

    if (signInError) {
      return NextResponse.json(
        { error: signInError.message },
        { status: 400 }
      );
    }

    const user = await syncSupabaseUserToDb({
      id: created.user.id,
      email: created.user.email,
      fullName: body.fullName,
      phoneNumber: body.phoneNumber ?? null,
    });

    return NextResponse.json({ user }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

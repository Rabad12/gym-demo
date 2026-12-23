import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-response";
import { syncSupabaseUserToDb } from "@/lib/auth";
import { releaseDeletedEmail } from "@/lib/account";
import { clientIp, rateLimited } from "@/lib/rate-limit";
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

    // Akun lama yang sudah dihapus bisa masih memakai email ini.
    await releaseDeletedEmail(body.email);

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.signUp({
      email: body.email,
      password: body.password,
      options: {
        emailRedirectTo: new URL("/auth/confirm", req.url).toString(),
        data: { full_name: body.fullName, phone_number: body.phoneNumber ?? null },
      },
    });

    if (error) {
      const alreadyExists = /already registered/i.test(error.message);
      return NextResponse.json(
        { error: alreadyExists ? "Email ini sudah terdaftar. Silakan masuk." : error.message },
        { status: alreadyExists ? 409 : 400 }
      );
    }

    // With "Confirm email" on in Supabase there is no session until the link in the email is opened.
    // An email that is already in use gets the same answer.
    if (!data.session || !data.user?.email) {
      return NextResponse.json({ needsConfirmation: true }, { status: 201 });
    }

    const user = await syncSupabaseUserToDb({
      id: data.user.id,
      email: data.user.email,
      fullName: body.fullName,
      phoneNumber: body.phoneNumber ?? null,
    });

    return NextResponse.json({ user }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

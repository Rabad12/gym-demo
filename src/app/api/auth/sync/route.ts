import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-response";
import { syncSupabaseUserToDb } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const syncSchema = z.object({
  fullName: z.string().min(2).max(100).optional(),
  phoneNumber: z.string().max(30).optional().nullable(),
});

export async function POST(req: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user: authUser },
    } = await supabase.auth.getUser();

    if (!authUser || !authUser.email) {
      return NextResponse.json(
        { error: "Sesi autentikasi tidak ditemukan." },
        { status: 401 }
      );
    }

    const body = syncSchema.parse(await req.json().catch(() => ({})));
    const meta = authUser.user_metadata as
      | { full_name?: string; phone_number?: string }
      | undefined;

    const user = await syncSupabaseUserToDb({
      id: authUser.id,
      email: authUser.email,
      fullName: body.fullName ?? meta?.full_name,
      phoneNumber: body.phoneNumber ?? meta?.phone_number ?? null,
    });

    return NextResponse.json({ user });
  } catch (err) {
    return handleApiError(err);
  }
}

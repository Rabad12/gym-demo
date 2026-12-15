import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Sesi Supabase masih ada tapi akun aplikasi sudah tidak aktif (dihapus).
// Cookie harus dihapus di server; kalau tidak, proxy dan halaman saling memantulkan ke /login dan /dashboard.
export async function GET(req: Request) {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  return NextResponse.redirect(new URL("/login", req.url));
}

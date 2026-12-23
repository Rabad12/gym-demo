import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const EMAIL_LINK_TYPES = ["email", "signup", "recovery"] as const;

// Target of the links in Supabase's emails (confirm an address, reset a password).
// token_hash comes from our own email templates, code from Supabase's default ones.
export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;
  const type = EMAIL_LINK_TYPES.find((t) => t === params.get("type"));
  const tokenHash = params.get("token_hash");
  const code = params.get("code");

  const supabase = await createSupabaseServerClient();
  const result =
    tokenHash && type
      ? await supabase.auth.verifyOtp({ type, token_hash: tokenHash })
      : code
        ? await supabase.auth.exchangeCodeForSession(code)
        : null;

  if (!result || result.error) {
    return NextResponse.redirect(new URL("/login?link=invalid", req.url));
  }
  const isReset = type === "recovery" || params.has("reset");
  return NextResponse.redirect(new URL(isReset ? "/reset-password" : "/dashboard", req.url));
}

import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function proxy(request: NextRequest) {
  // TRACE echoes the request back and this app never uses it; refuse it before any other work.
  if (request.method === "TRACE" || request.method === "TRACK") {
    return new NextResponse(null, { status: 405 });
  }

  // Only scripts carrying this request's nonce run, plus the ones they load (Midtrans Snap).
  const nonce = btoa(crypto.randomUUID());
  const csp = [
    // React needs eval in development only.
    `script-src 'nonce-${nonce}' 'strict-dynamic'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "object-src 'none'",
  ].join("; ");
  // Next.js reads the nonce from this request header and puts it on its own scripts.
  request.headers.set("Content-Security-Policy", csp);
  request.headers.set("x-nonce", nonce);

  const response = await refreshSession(request);
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

async function refreshSession(request: NextRequest): Promise<NextResponse> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    return NextResponse.next({ request });
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  // Refreshes an expired session cookie; verifies locally instead of calling Supabase Auth.
  const { data } = await supabase.auth.getClaims();

  // Pressing Back after paying lands on /register or /login, which looks like a logout.
  const path = request.nextUrl.pathname;
  if (data?.claims && (path === "/login" || path === "/register")) {
    const redirect = NextResponse.redirect(new URL("/dashboard", request.url));
    for (const cookie of response.cookies.getAll()) {
      redirect.cookies.set(cookie);
    }
    return redirect;
  }
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};

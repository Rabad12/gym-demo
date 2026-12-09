import { createBrowserClient } from "@supabase/ssr";

export function createSupabaseBrowserClient() {
  // NEXT_PUBLIC_* hanya di-inline oleh bundler kalau diakses secara statis.
  // `process.env[name]` (akses dinamis) tidak diganti, sehingga di browser
  // nilainya undefined dan memicu error "belum dikonfigurasi".
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error(
      "NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_ANON_KEY belum dikonfigurasi."
    );
  }

  return createBrowserClient(url, anonKey);
}

const AUTH_ERROR_MESSAGES: Array<[RegExp, string]> = [
  [
    /email rate limit exceeded/i,
    "Terlalu banyak email konfirmasi terkirim dari server Supabase (batas bawaan ±2 email/jam). Matikan opsi \"Confirm email\" di Dashboard Supabase → Authentication → Providers → Email, atau tunggu ±1 jam lalu coba lagi.",
  ],
  [
    /user already registered/i,
    "Email ini sudah terdaftar. Silakan masuk, atau cek kotak masuk untuk konfirmasi.",
  ],
  [
    /email not confirmed/i,
    "Email belum dikonfirmasi. Buka link di inbox, atau matikan opsi \"Confirm email\" di Dashboard Supabase.",
  ],
  [
    /invalid login credentials/i,
    "Email atau kata sandi salah.",
  ],
  [
    /password should be at least/i,
    "Kata sandi terlalu pendek (minimal 6 karakter).",
  ],
  [
    /unable to validate email address|invalid format/i,
    "Format email tidak valid.",
  ],
  [
    /signups not allowed/i,
    "Pendaftaran akun sedang dinonaktifkan di Supabase.",
  ],
  [
    /fetch failed|failed to fetch|networkerror/i,
    "Tidak bisa menghubungi server Supabase. Periksa koneksi dan konfigurasi NEXT_PUBLIC_SUPABASE_URL.",
  ],
];

export function translateAuthError(message: string | null | undefined): string {
  if (!message) {
    return "Terjadi kesalahan saat memproses autentikasi.";
  }

  for (const [pattern, translated] of AUTH_ERROR_MESSAGES) {
    if (pattern.test(message)) {
      return translated;
    }
  }

  return message;
}

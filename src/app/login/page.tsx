"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Button, Card, Input, Label } from "@/components/ui/primitives";
import { translateAuthError } from "@/lib/auth-errors";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const linkInvalid = useSearchParams().get("link") === "invalid";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const supabase = createSupabaseBrowserClient();
      const { error: authError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (authError) {
        setError(translateAuthError(authError.message));
        return;
      }

      // The sync response already carries the user's role, so no second request is needed.
      const synced = await fetch("/api/auth/sync", { method: "POST" })
        .then((r) => (r.ok ? (r.json() as Promise<{ user?: { role?: string } }>) : null))
        .catch(() => null);

      // Setiap role langsung ke halaman kerjanya.
      const role = synced?.user?.role;
      router.push(role === "ADMIN" ? "/admin" : role === "TRAINER" ? "/trainer" : "/dashboard");
      router.refresh();
    } catch (err) {
      setError(
        translateAuthError(err instanceof Error ? err.message : null)
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main
      id="main-content"
      className="min-h-screen flex items-center justify-center bg-slate-50 px-4 py-12"
    >
      <Card className="w-full max-w-md space-y-6">
        <div>
          <Link href="/" className="text-sm font-semibold text-emerald-700 hover:underline">
            ← Kembali ke Beranda
          </Link>
          <h1 className="mt-3 text-2xl font-extrabold text-slate-900">
            Masuk ke Apex Gym
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Kelola membership, buka kartu QR absensi, dan pesan jadwal Personal Trainer.
          </p>
        </div>

        {linkInvalid && !error && (
          <div
            role="status"
            className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          >
            Link dari email sudah dipakai atau kedaluwarsa. Coba masuk dulu. Kalau gagal, pakai &ldquo;Lupa kata
            sandi&rdquo;.
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <Label htmlFor="login-email">
              Alamat Email <span aria-hidden="true">*</span>
            </Label>
            <Input
              id="login-email"
              name="email"
              type="email"
              required
              autoComplete="username"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="next"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={Boolean(error)}
            />
          </div>

          <div>
            <Label htmlFor="login-password">
              Kata Sandi <span aria-hidden="true">*</span>
            </Label>
            <div className="relative">
              <Input
                id="login-password"
                name="password"
                type={showPassword ? "text" : "password"}
                required
                minLength={6}
                autoComplete="current-password"
                enterKeyHint="done"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="pr-12"
                aria-invalid={Boolean(error)}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-pressed={showPassword}
                aria-label={
                  showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"
                }
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-slate-600 hover:bg-slate-100"
              >
                {showPassword ? (
                  <EyeOff className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <Eye className="h-5 w-5" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <Button type="submit" disabled={submitting} className="w-full min-h-[48px]">
            {submitting ? "Memproses..." : "Masuk"}
          </Button>
        </form>

        <p className="text-center text-sm">
          <Link href="/forgot-password" className="font-semibold text-emerald-700 hover:underline">
            Lupa kata sandi?
          </Link>
        </p>

        <p className="text-center text-sm text-slate-600">
          Belum punya akun?{" "}
          <Link href="/register" className="font-semibold text-emerald-700 hover:underline">
            Daftar Member Baru
          </Link>
        </p>
      </Card>
    </main>
  );
}

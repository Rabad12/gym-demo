"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, Card, Input, Label } from "@/components/ui/primitives";
import { translateAuthError } from "@/lib/auth-errors";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const { error: authError } = await createSupabaseBrowserClient().auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/auth/confirm?reset=1`,
      });
      if (authError) setError(translateAuthError(authError.message));
      else setSent(true);
    } catch (err) {
      setError(translateAuthError(err instanceof Error ? err.message : null));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main id="main-content" className="min-h-screen flex items-center justify-center bg-slate-50 px-4 py-12">
      <Card className="w-full max-w-md space-y-6">
        <div>
          <Link href="/login" className="text-sm font-semibold text-emerald-700 hover:underline">
            ← Kembali ke halaman masuk
          </Link>
          <h1 className="mt-3 text-2xl font-extrabold text-slate-900">Lupa Kata Sandi</h1>
          <p className="mt-1 text-sm text-slate-600">Kami kirim link untuk membuat kata sandi baru.</p>
        </div>

        {error && (
          <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            {error}
          </div>
        )}

        {sent ? (
          <p
            role="status"
            className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
          >
            Kalau email itu terdaftar, link-nya sudah dikirim. Cek juga folder spam, dan buka di browser ini.
          </p>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <Label htmlFor="forgot-email">Alamat Email</Label>
              <Input
                id="forgot-email"
                name="email"
                type="email"
                required
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <Button type="submit" disabled={submitting} className="w-full min-h-[48px]">
              {submitting ? "Mengirim..." : "Kirim Link"}
            </Button>
          </form>
        )}
      </Card>
    </main>
  );
}

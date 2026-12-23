"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Card, Input, Label } from "@/components/ui/primitives";
import { translateAuthError } from "@/lib/auth-errors";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error: authError } = await supabase.auth.updateUser({ password });
      if (authError?.code === "insufficient_aal") {
        // Supabase wants the authenticator code first on accounts that have one.
        router.push("/mfa?reset=1");
        return;
      }
      if (authError) {
        setError(translateAuthError(authError.message));
        return;
      }
      // Whoever knew the old password must not stay logged in.
      await supabase.auth.signOut({ scope: "others" });
      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setError(translateAuthError(err instanceof Error ? err.message : null));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main id="main-content" className="min-h-screen flex items-center justify-center bg-slate-50 px-4 py-12">
      <Card className="w-full max-w-md space-y-6">
        <h1 className="text-2xl font-extrabold text-slate-900">Buat Kata Sandi Baru</h1>

        {error && (
          <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <Label htmlFor="new-password">Kata Sandi Baru</Label>
            <Input
              id="new-password"
              name="password"
              type="password"
              required
              minLength={8}
              maxLength={72}
              aria-describedby="new-password-help"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <p id="new-password-help" className="mt-1 text-xs text-slate-500">
              Minimal 8 karakter.
            </p>
          </div>
          <Button type="submit" disabled={submitting} className="w-full min-h-[48px]">
            {submitting ? "Menyimpan..." : "Simpan"}
          </Button>
        </form>
      </Card>
    </main>
  );
}

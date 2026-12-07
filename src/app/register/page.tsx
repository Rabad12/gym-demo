"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Button, Card, Input, Label } from "@/components/ui/primitives";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function RegisterPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{
    type: "error" | "success";
    text: string;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setStatusMsg(null);
    setSubmitting(true);

    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            full_name: fullName.trim(),
            phone_number: phoneNumber.trim() || null,
          },
        },
      });

      if (error) {
        setStatusMsg({ type: "error", text: error.message });
        return;
      }

      if (data.session) {
        await fetch("/api/auth/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fullName: fullName.trim(),
            phoneNumber: phoneNumber.trim() || null,
          }),
        });
        router.push("/dashboard");
        router.refresh();
        return;
      }

      setStatusMsg({
        type: "success",
        text: "Pendaftaran berhasil! Silakan cek email Anda untuk konfirmasi sebelum masuk.",
      });
    } catch (err) {
      setStatusMsg({
        type: "error",
        text:
          err instanceof Error
            ? err.message
            : "Gagal mendaftar. Periksa konfigurasi Supabase.",
      });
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
            Daftar Akun Member
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Buat akun untuk membeli paket membership dan mendapatkan kartu QR dinamis.
          </p>
        </div>

        {statusMsg && (
          <div
            role={statusMsg.type === "error" ? "alert" : "status"}
            className={
              statusMsg.type === "error"
                ? "rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
                : "rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
            }
          >
            {statusMsg.text}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label htmlFor="reg-name">
              Nama Lengkap <span aria-hidden="true">*</span>
            </Label>
            <Input
              id="reg-name"
              name="fullName"
              type="text"
              required
              minLength={2}
              autoComplete="name"
              enterKeyHint="next"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </div>

          <div>
            <Label htmlFor="reg-phone">Nomor WhatsApp / Telepon</Label>
            <Input
              id="reg-phone"
              name="phoneNumber"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              enterKeyHint="next"
              placeholder="0812xxxxxxxx"
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
            />
          </div>

          <div>
            <Label htmlFor="reg-email">
              Alamat Email <span aria-hidden="true">*</span>
            </Label>
            <Input
              id="reg-email"
              name="email"
              type="email"
              required
              autoComplete="email"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="next"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div>
            <Label htmlFor="reg-password">
              Kata Sandi <span aria-hidden="true">*</span>
            </Label>
            <div className="relative">
              <Input
                id="reg-password"
                name="password"
                type={showPassword ? "text" : "password"}
                required
                minLength={8}
                aria-describedby="reg-password-help"
                autoComplete="new-password"
                enterKeyHint="done"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="pr-12"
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
            <p id="reg-password-help" className="mt-1 text-xs text-slate-500">
              Minimal 8 karakter.
            </p>
          </div>

          <Button type="submit" disabled={submitting} className="w-full min-h-[48px]">
            {submitting ? "Mendaftarkan..." : "Daftar Sekarang"}
          </Button>
        </form>

        <p className="text-center text-sm text-slate-600">
          Sudah memiliki akun?{" "}
          <Link href="/login" className="font-semibold text-emerald-700 hover:underline">
            Masuk di sini
          </Link>
        </p>
      </Card>
    </main>
  );
}

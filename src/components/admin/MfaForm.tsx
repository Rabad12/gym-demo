"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, Card, Input, Label } from "@/components/ui/primitives";
import { translateAuthError } from "@/lib/auth-errors";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

/** Asks an admin for the authenticator code, or sets the authenticator up the first time. */
export function MfaForm({ next }: { next: string }) {
  const router = useRouter();
  const [loaded, setLoaded] = useState(false);
  const [factorId, setFactorId] = useState<string | null>(null);
  const [setup, setSetup] = useState<{ qr: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void createSupabaseBrowserClient()
      .auth.mfa.listFactors()
      .then(({ data, error: listError }) => {
        if (listError) {
          setError(translateAuthError(listError.message));
          return;
        }
        setFactorId(data.totp[0]?.id ?? null);
        setLoaded(true);
      });
  }, []);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(translateAuthError(err instanceof Error ? err.message : null));
    } finally {
      setBusy(false);
    }
  }

  const startSetup = () =>
    run(async () => {
      const { mfa } = createSupabaseBrowserClient().auth;
      // An earlier setup that was never finished blocks a new one.
      const { data: factors } = await mfa.listFactors();
      for (const f of factors?.all.filter((x) => x.status === "unverified") ?? []) {
        await mfa.unenroll({ factorId: f.id });
      }
      const { data, error: enrollError } = await mfa.enroll({ factorType: "totp" });
      if (enrollError) throw enrollError;
      setSetup({ qr: data.totp.qr_code, secret: data.totp.secret });
      setFactorId(data.id);
    });

  const verify = () =>
    run(async () => {
      const { error: verifyError } = await createSupabaseBrowserClient().auth.mfa.challengeAndVerify({
        factorId: factorId!,
        code: code.trim(),
      });
      if (verifyError) throw verifyError;
      router.push(next);
      router.refresh();
    });

  return (
    <Card className="w-full max-w-md space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">Verifikasi Admin</h1>
        <p className="mt-1 text-sm text-slate-600">
          Akun admin butuh kode dari aplikasi authenticator, misalnya Google Authenticator.
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      {loaded && !factorId && (
        <Button disabled={busy} onClick={() => void startSetup()} className="w-full min-h-[48px]">
          Siapkan authenticator
        </Button>
      )}

      {setup && (
        <div className="space-y-3 text-sm text-slate-700">
          <p>Scan QR ini di aplikasi authenticator, lalu isi kode 6 angkanya.</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={setup.qr} alt="QR untuk aplikasi authenticator" className="mx-auto h-48 w-48" />
          <p className="break-all">
            Tidak bisa scan? Ketik kunci ini: <strong>{setup.secret}</strong>
          </p>
        </div>
      )}

      {factorId && (
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            void verify();
          }}
        >
          <div>
            <Label htmlFor="mfa-code">Kode 6 angka</Label>
            <Input
              id="mfa-code"
              name="code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </div>
          <Button type="submit" disabled={busy} className="w-full min-h-[48px]">
            {busy ? "Memeriksa..." : "Verifikasi"}
          </Button>
        </form>
      )}

      <p className="text-center text-sm">
        {/* A plain link: signing out must be a full page load. */}
        <a href="/auth/signout" className="font-semibold text-slate-600 hover:underline">
          Keluar
        </a>
      </p>
    </Card>
  );
}

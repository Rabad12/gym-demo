"use client";

import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { CheckCircle2, RefreshCw, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { formatJakartaTime, getTodayJakartaDateStr } from "@/lib/timezone";

export function DynamicQrCard() {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [code, setCode] = useState<string>("");
  const [secondsLeft, setSecondsLeft] = useState<number>(60);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<boolean>(false);
  const [checkedInAt, setCheckedInAt] = useState<string | null>(null);

  // Bumping this reloads the QR (button and countdown).
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await fetch("/api/qr/token", { cache: "no-store" });
        const data = (await res.json()) as {
          token?: string;
          code?: string;
          ttlSeconds?: number;
          checkedInAt?: string | null;
          error?: string;
        };
        if (res.ok && data.checkedInAt) {
          if (active) setCheckedInAt(data.checkedInAt);
          return;
        }
        if (!res.ok || !data.token) {
          throw new Error(data.error ?? "Gagal memuat token QR.");
        }
        const url = await QRCode.toDataURL(data.token, {
          width: 280,
          margin: 2,
          color: { dark: "#0f172a", light: "#ffffff" },
        });
        if (!active) return;
        setCode(data.code ?? "");
        setQrDataUrl(url);
        setSecondsLeft(data.ttlSeconds ?? 60);
        setError(null);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Gagal membuat QR.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [refreshKey]);

  // At 0 the countdown stops until a load succeeds, so a failing load does not loop.
  useEffect(() => {
    if (secondsLeft === 0 || checkedInAt) return;
    const timer = setTimeout(() => {
      if (secondsLeft === 1) setRefreshKey((k) => k + 1);
      setSecondsLeft(secondsLeft - 1);
    }, 1000);
    return () => clearTimeout(timer);
  }, [secondsLeft, checkedInAt]);

  // The scan happens on the admin's device, so poll to close the QR right after it.
  useEffect(() => {
    if (checkedInAt) {
      // Page left open past 00:00 WIB: reopen the QR for the new day.
      const checkedInDay = getTodayJakartaDateStr(new Date(checkedInAt));
      const timer = setInterval(() => {
        if (getTodayJakartaDateStr() === checkedInDay) return;
        setCheckedInAt(null);
        setQrDataUrl(null);
        setLoading(true);
        setRefreshKey((k) => k + 1);
      }, 30000);
      return () => clearInterval(timer);
    }
    const timer = setInterval(async () => {
      if (document.hidden) return;
      try {
        const res = await fetch("/api/qr/token?status", { cache: "no-store" });
        const data = (await res.json()) as { checkedInAt?: string | null };
        if (res.ok && data.checkedInAt) setCheckedInAt(data.checkedInAt);
      } catch {
        // Network blip: the next tick retries.
      }
    }, 5000);
    return () => clearInterval(timer);
  }, [checkedInAt]);

  if (checkedInAt) {
    return (
      <section className="flex flex-col items-center rounded-2xl bg-[#0D0F0E] p-6 text-center text-[#F6F7F6] shadow-sm">
        <div className="flex w-full items-center justify-between gap-2">
          <h2 className="text-lg font-bold">Kartu Absensi QR</h2>
          <span className="rounded-full bg-[#242826] px-2.5 py-0.5 text-xs font-semibold text-[#F6F7F6]/80">
            Selesai
          </span>
        </div>
        <div
          role="status"
          className="mt-5 flex h-64 w-64 flex-col items-center justify-center gap-3 rounded-2xl bg-[#242826] p-4"
        >
          <CheckCircle2 className="h-14 w-14 text-[#C8F904]" aria-hidden="true" />
          <p className="text-base font-bold">Sudah absen hari ini</p>
          <p className="text-sm text-[#F6F7F6]/70">
            Check-in pukul {formatJakartaTime(checkedInAt)} WIB
          </p>
        </div>
        <p className="mt-4 text-xs text-[#F6F7F6]/60">
          QR absensi aktif lagi besok mulai pukul 00:00 WIB.
        </p>
      </section>
    );
  }

  return (
    <section className="flex flex-col items-center rounded-2xl bg-[#0D0F0E] p-6 text-center text-[#F6F7F6] shadow-sm">
      <div className="flex w-full items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-[#C8F904]" aria-hidden="true" />
          <h2 className="text-lg font-bold">Kartu Absensi QR</h2>
        </div>
        <span className="rounded-full bg-[#C8F904] px-2.5 py-0.5 text-xs font-semibold text-[#111312]">
          Aktif
        </span>
      </div>

      <p className="mt-1 text-xs text-[#F6F7F6]/60">
        Token berganti otomatis setiap 60 detik untuk mencegah penyalahgunaan screenshot.
      </p>

      <div className="mt-5 flex h-64 w-64 items-center justify-center rounded-2xl bg-white p-3">
        {loading && !qrDataUrl ? (
          <span className="text-sm text-slate-500">Membuat QR...</span>
        ) : error ? (
          <span role="alert" className="px-3 text-sm text-rose-600">
            {error}
          </span>
        ) : qrDataUrl ? (
          <img
            src={qrDataUrl}
            alt="Kode QR dinamis untuk absensi masuk gym"
            width={240}
            height={240}
            className="h-60 w-60 rounded-lg"
          />
        ) : null}
      </div>

      <div className="mt-4 w-full max-w-xs space-y-2">
        <div className="flex items-center justify-between text-xs font-semibold text-[#F6F7F6]/80">
          <span className="inline-flex items-center gap-1">
            <ShieldCheck className="h-3.5 w-3.5 text-[#C8F904]" aria-hidden="true" />
            JWT Dinamis
          </span>
          <span aria-live="off">Refresh dalam {secondsLeft}d</span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full bg-[#C8F904] transition-all duration-1000"
            style={{ width: `${Math.max(0, (secondsLeft / 60) * 100)}%` }}
          />
        </div>
      </div>

      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <Button
          onClick={() => {
            setLoading(true);
            setRefreshKey((k) => k + 1);
          }}
          disabled={loading}
          className="bg-[#C8F904] text-[#111312] hover:bg-[#C8F904]/90"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          Perbarui QR
        </Button>
        {code && (
          <Button
            variant="ghost"
            aria-expanded={revealed}
            onClick={() => setRevealed((v) => !v)}
            className="text-[#F6F7F6] hover:bg-white/10"
          >
            {revealed ? "Sembunyikan Token" : "Tampilkan Token"}
          </Button>
        )}
      </div>
      {revealed && code && (
        <p className="mt-3 rounded-lg bg-[#242826] px-4 py-2 text-base font-bold tracking-[0.25em] text-[#F6F7F6]">
          {code}
        </p>
      )}
    </section>
  );
}

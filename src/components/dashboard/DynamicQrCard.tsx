"use client";

import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { CheckCircle2, RefreshCw, ShieldCheck } from "lucide-react";
import { Badge, Button, Card } from "@/components/ui/primitives";
import { formatJakartaTime, getTodayJakartaDateStr } from "@/lib/timezone";

export function DynamicQrCard() {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [token, setToken] = useState<string>("");
  const [secondsLeft, setSecondsLeft] = useState<number>(60);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);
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
        setToken(data.token);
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
      <Card className="flex flex-col items-center text-center">
        <div className="flex w-full items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-slate-900">Kartu Absensi QR</h2>
          <Badge tone="sky">Selesai</Badge>
        </div>
        <div
          role="status"
          className="mt-5 flex h-64 w-64 flex-col items-center justify-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4"
        >
          <CheckCircle2 className="h-14 w-14 text-emerald-600" aria-hidden="true" />
          <p className="text-base font-bold text-emerald-950">Sudah absen hari ini</p>
          <p className="text-sm text-emerald-800">
            Check-in pukul {formatJakartaTime(checkedInAt)} WIB
          </p>
        </div>
        <p className="mt-4 text-xs text-slate-500">
          QR absensi aktif lagi besok mulai pukul 00:00 WIB.
        </p>
      </Card>
    );
  }

  async function handleCopyToken() {
    if (!token) return;
    await navigator.clipboard.writeText(token);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <Card className="flex flex-col items-center text-center">
      <div className="flex w-full items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-slate-900">Kartu Absensi QR</h2>
        <Badge tone="emerald">Aktif</Badge>
      </div>

      <p className="mt-1 text-xs text-slate-500">
        Token berganti otomatis setiap 60 detik untuk mencegah penyalahgunaan screenshot.
      </p>

      <div className="mt-5 flex h-64 w-64 items-center justify-center rounded-2xl border border-slate-200 bg-white p-3 shadow-inner">
        {loading && !qrDataUrl ? (
          <span className="text-sm text-slate-500">Membuat QR...</span>
        ) : error ? (
          <span role="alert" className="text-sm text-rose-600 px-3">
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
        <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
          <span className="inline-flex items-center gap-1">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
            JWT Dinamis
          </span>
          <span aria-live="off">Refresh dalam {secondsLeft}d</span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full bg-emerald-600 transition-all duration-1000"
            style={{ width: `${Math.max(0, (secondsLeft / 60) * 100)}%` }}
          />
        </div>
      </div>

      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <Button
          variant="outline"
          onClick={() => {
            setLoading(true);
            setRefreshKey((k) => k + 1);
          }}
          disabled={loading}
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          Perbarui QR
        </Button>
        {token && (
          <Button variant="ghost" onClick={() => void handleCopyToken()}>
            {copied ? "Token Tersalin" : "Salin Token"}
          </Button>
        )}
      </div>
    </Card>
  );
}

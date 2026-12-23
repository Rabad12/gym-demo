"use client";

import jsQR from "jsqr";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, CameraOff, CheckCircle2, XCircle } from "lucide-react";
import { Badge, Button, Card, Input, Label } from "@/components/ui/primitives";
import { formatJakartaDateTime } from "@/lib/timezone";

export interface RecentAttendanceRow {
  id: string;
  memberName: string;
  status: "GRANTED" | "DENIED";
  denialReason: string | null;
  checkInTime: string;
  checkOutTime: string | null;
}

interface ScanOutcome {
  granted: boolean;
  message: string;
  reason?: string;
  memberName?: string;
}

export function QrScannerPanel({
  recentAttendances,
  stats,
}: {
  recentAttendances: RecentAttendanceRow[];
  stats: { checkInToday: number; inStudio: number; deniedToday: number };
}) {
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [cameraOn, setCameraOn] = useState(false);
  const [manualToken, setManualToken] = useState("");
  const [processing, setProcessing] = useState(false);
  const [outcome, setOutcome] = useState<ScanOutcome | null>(null);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setCameraOn(false);
  }, []);

  const submitToken = useCallback(
    async (token: string) => {
      if (!token.trim() || processing) return;
      setProcessing(true);
      try {
        const res = await fetch("/api/attendances/check-in", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: token.trim() }),
        });
        const data = await res.json();

        setOutcome({
          granted: Boolean(data.granted),
          message: data.message ?? data.error ?? "Gagal memproses QR.",
          reason: data.reason,
          memberName: data.member?.fullName,
        });
        setManualToken("");
        router.refresh();
      } catch (err) {
        setOutcome({
          granted: false,
          message: err instanceof Error ? err.message : "Error jaringan.",
        });
      } finally {
        setProcessing(false);
      }
    },
    [processing, router]
  );

  async function startCamera() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraOn(true);
    } catch {
      setOutcome({
        granted: false,
        message:
          "Tidak dapat mengakses kamera. Gunakan input token manual di samping.",
      });
    }
  }

  useEffect(() => {
    if (!cameraOn) return;
    let rafId = 0;

    const tick = () => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA && !processing) {
        // Decode a small copy: full 1080p frames at 60fps overheat phones.
        const scale = Math.min(1, 480 / video.videoWidth);
        canvas.width = Math.round(video.videoWidth * scale);
        canvas.height = Math.round(video.videoHeight * scale);
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const code = jsQR(imageData.data, imageData.width, imageData.height);
          if (code?.data) {
            stopCamera();
            void submitToken(code.data);
            return;
          }
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [cameraOn, processing, stopCamera, submitToken]);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  async function handleCheckOut(attendanceId: string) {
    await fetch(`/api/attendances/${attendanceId}/checkout`, {
      method: "PATCH",
    });
    router.refresh();
  }

  return (
    <div className="space-y-8">
      {outcome && (
        <div
          role={outcome.granted ? "status" : "alert"}
          className={`flex items-center gap-3 rounded-2xl border p-5 ${
            outcome.granted
              ? "border-emerald-300 bg-emerald-50 text-emerald-950"
              : "border-rose-300 bg-rose-50 text-rose-950"
          }`}
        >
          {outcome.granted ? (
            <CheckCircle2 className="h-7 w-7 text-emerald-600 shrink-0" aria-hidden="true" />
          ) : (
            <XCircle className="h-7 w-7 text-rose-600 shrink-0" aria-hidden="true" />
          )}
          <div>
            <p className="font-bold text-base">
              {outcome.granted ? "AKSES DITERIMA (GRANTED)" : "AKSES DITOLAK (DENIED)"}
            </p>
            {outcome.granted && outcome.memberName && (
              <>
                <p className="mt-1 text-2xl font-extrabold">{outcome.memberName}</p>
                <p className="text-sm font-semibold">
                  Pastikan ini orangnya. Kalau belum kenal, minta kartu identitas, karena QR bisa diteruskan ke orang lain.
                </p>
              </>
            )}
            <p className="text-sm">{outcome.message}</p>
            {outcome.reason && (
              <p className="text-xs font-mono mt-1 opacity-80">
                Kode: {outcome.reason}
              </p>
            )}
          </div>
        </div>
      )}

      <div className="space-y-6">
        <div className="space-y-6">
          <div className="flex items-center justify-between gap-2 rounded-2xl bg-[#0D0F0E] p-5 text-[#F6F7F6]">
            <h2 className="text-lg font-bold">
              Pemindai Kamera QR
            </h2>
            {cameraOn ? (
              <Button variant="danger" onClick={stopCamera}>
                <CameraOff className="h-4 w-4" aria-hidden="true" />
                Matikan Kamera
              </Button>
            ) : (
              <Button onClick={() => void startCamera()}>
                <Camera className="h-4 w-4" aria-hidden="true" />
                Aktifkan Kamera
              </Button>
            )}
          </div>

          <div className="rounded-2xl bg-[#0D0F0E] p-3">
            <div className="relative mx-auto aspect-square h-[calc(100svh-14rem)] max-w-full overflow-hidden rounded-xl border-2 border-[#C8F904]/60 bg-[#111312] flex items-center justify-center">
              <video
                ref={videoRef}
                playsInline
                muted
                className={cameraOn ? "h-full w-full object-cover" : "hidden"}
              />
              {!cameraOn && (
                <p className="px-4 text-center text-sm text-[#F6F7F6]/60">
                  Klik &quot;Aktifkan Kamera&quot; untuk memindai kartu QR member.
                </p>
              )}
              <canvas ref={canvasRef} className="hidden" />
            </div>
          </div>
        </div>

        <Card className="space-y-3 p-4">
          <h2 className="text-base font-bold text-slate-900">
            Verifikasi Manual Kode
          </h2>
          <p className="text-sm text-slate-600">
            Alternatif jika perangkat tidak punya kamera atau kamera tidak bisa membaca QR. Masukkan kode 10 karakter dari kartu QR member; kode berlaku 60 detik.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitToken(manualToken);
            }}
            className="space-y-4"
          >
            <div>
              <Label htmlFor="manual-qr-token">Kode QR Member</Label>
              <Input
                id="manual-qr-token"
                type="text"
                required
                placeholder="Masukkan kode dari Kartu QR Member..."
                value={manualToken}
                onChange={(e) => setManualToken(e.target.value)}
              />
            </div>
            <Button type="submit" disabled={processing || !manualToken.trim()}>
              {processing ? "Memverifikasi..." : "Verifikasi Check-in"}
            </Button>
          </form>
        </Card>
      </div>

      <section className="grid gap-4 sm:grid-cols-3">
        <Card className="space-y-1 p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Check-in hari ini</p>
          <p className="text-3xl font-extrabold tabular-nums text-slate-900">{stats.checkInToday}</p>
        </Card>
        <Card className="space-y-1 p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Sedang di studio</p>
          <p className="text-3xl font-extrabold tabular-nums text-slate-900">{stats.inStudio}</p>
        </Card>
        <Card className="space-y-1 p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Akses ditolak hari ini</p>
          <p className="text-3xl font-extrabold tabular-nums text-rose-700">{stats.deniedToday}</p>
        </Card>
      </section>

      <Card>
        <h2 className="text-lg font-bold text-slate-900">
          Log Absensi Terbaru
        </h2>
        <div className="mt-4 space-y-2.5">
          {recentAttendances.length === 0 ? (
            <p className="text-sm text-slate-500">Belum ada check-in hari ini.</p>
          ) : (
            recentAttendances.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3.5"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-900">
                      {item.memberName}
                    </span>
                    <Badge tone={item.status === "GRANTED" ? "emerald" : "rose"}>
                      {item.status}
                    </Badge>
                    {item.denialReason && (
                      <span className="text-xs font-mono text-rose-700">
                        {item.denialReason}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    Masuk: {formatJakartaDateTime(item.checkInTime)}
                    {item.checkOutTime
                      ? ` • Keluar: ${formatJakartaDateTime(item.checkOutTime)}`
                      : ""}
                  </p>
                </div>

                {item.status === "GRANTED" && !item.checkOutTime && (
                  <Button
                    variant="outline"
                    onClick={() => void handleCheckOut(item.id)}
                  >
                    Catat Check-out
                  </Button>
                )}
              </div>
            ))
          )}
        </div>
      </Card>
    </div>
  );
}

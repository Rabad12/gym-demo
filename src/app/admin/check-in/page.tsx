import { Role } from "@prisma/client";
import { redirect } from "next/navigation";
import { Navbar } from "@/components/Navbar";
import { QrScannerPanel } from "@/components/admin/QrScannerPanel";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { startOfJakartaDay } from "@/lib/timezone";

export const dynamic = "force-dynamic";

export default async function AdminCheckInPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/auth/signout");
  if (user.role !== Role.ADMIN) redirect("/dashboard");
  if (user.mfaPending) redirect("/mfa");

  const startOfToday = startOfJakartaDay(new Date());
  const [recentAttendances, checkInToday, deniedToday, inStudio] = await Promise.all([
    prisma.attendance.findMany({
      include: { user: { select: { fullName: true } } },
      orderBy: { checkInTime: "desc" },
      take: 25,
    }),
    prisma.attendance.count({
      where: { status: "GRANTED", checkInTime: { gte: startOfToday } },
    }),
    prisma.attendance.count({
      where: { status: "DENIED", checkInTime: { gte: startOfToday } },
    }),
    prisma.attendance.count({
      where: { status: "GRANTED", checkOutTime: null, checkInTime: { gte: startOfToday } },
    }),
  ]);

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar
        user={{ id: user.id, fullName: user.fullName, role: user.role }}
      />
      <main id="main-content" className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 space-y-6">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">
            Meja Resepsionis & Scanner QR
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Validasi token JWT 60 detik, cegah replay, dan periksa status membership secara real-time.
          </p>
        </div>

        <QrScannerPanel
          stats={{ checkInToday, inStudio, deniedToday }}
          recentAttendances={recentAttendances.map((a) => ({
            id: a.id,
            memberName: a.user.fullName,
            status: a.status,
            denialReason: a.denialReason,
            checkInTime: a.checkInTime.toISOString(),
            checkOutTime: a.checkOutTime?.toISOString() ?? null,
          }))}
        />
      </main>
    </div>
  );
}

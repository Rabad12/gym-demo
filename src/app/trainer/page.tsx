import { Role } from "@prisma/client";
import { redirect } from "next/navigation";
import { Navbar } from "@/components/Navbar";
import { TrainerWorkspace } from "@/components/dashboard/TrainerWorkspace";
import { Card } from "@/components/ui/primitives";
import { getCurrentUser } from "@/lib/auth";
import { BOOKING_MAX_DAYS } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { startOfJakartaDay } from "@/lib/timezone";
import { groupTrainerSessions } from "@/lib/trainer-sessions";

export const dynamic = "force-dynamic";

const DAY_MS = 86_400_000;

export default async function TrainerPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/auth/signout");
  if (user.role === Role.ADMIN) redirect("/admin");
  if (user.role !== Role.TRAINER) redirect("/dashboard");

  const now = new Date();
  const dayStart = startOfJakartaDay(now);

  const profile = await prisma.trainerProfile.findUnique({
    where: { userId: user.id },
    include: {
      schedules: { orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }] },
      timeOffs: { where: { endAt: { gt: now } }, orderBy: { startAt: "asc" } },
      bookings: {
        where: {
          OR: [
            // CONFIRMED from any past day stays visible until marked done.
            { status: "CONFIRMED", sessionStart: { lt: new Date(dayStart.getTime() + (BOOKING_MAX_DAYS + 1) * DAY_MS) } },
            {
              status: "COMPLETED",
              sessionStart: { gte: dayStart, lt: new Date(dayStart.getTime() + DAY_MS) },
            },
          ],
        },
        include: { member: { select: { fullName: true } } },
        orderBy: { sessionStart: "asc" },
      },
    },
  });

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar user={{ id: user.id, fullName: user.fullName, role: user.role }} />
      <main id="main-content" className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 space-y-6">
        <div>
          <p className="text-sm font-semibold text-slate-600">Halo, {user.fullName}</p>
          <h1 className="mt-1 text-2xl font-extrabold text-slate-900 sm:text-3xl">Booking Trainer</h1>
          <p className="mt-1 text-sm text-slate-600">
            Pantau sesi 1-on-1 yang sudah dibooking member dan lihat jadwal kerja yang ditetapkan admin.
          </p>
        </div>
        {!profile ? (
          <Card>
            <p className="text-sm text-slate-600">
              Profil Trainer belum dibuat untuk akun ini. Minta Admin membuat profil trainer melalui Panel Admin.
            </p>
          </Card>
        ) : (
          <TrainerWorkspace
            nowIso={now.toISOString()}
            grouped={groupTrainerSessions(
              profile.bookings.map((b) => ({
                id: b.id,
                memberName: b.member.fullName,
                sessionStart: b.sessionStart.toISOString(),
                sessionEnd: b.sessionEnd.toISOString(),
                status: b.status as "CONFIRMED" | "COMPLETED",
                notes: b.notes,
              })),
              now
            )}
            schedules={profile.schedules.map((s) => ({
              dayOfWeek: s.dayOfWeek,
              startTime: s.startTime,
              endTime: s.endTime,
            }))}
            timeOffs={profile.timeOffs.map((t) => ({
              id: t.id,
              startAt: t.startAt.toISOString(),
              endAt: t.endAt.toISOString(),
              reason: t.reason,
            }))}
          />
        )}
      </main>
    </div>
  );
}

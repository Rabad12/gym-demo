import { Role } from "@prisma/client";
import { redirect } from "next/navigation";
import { Navbar } from "@/components/Navbar";
import { TrainerWorkspace } from "@/components/dashboard/TrainerWorkspace";
import { Card } from "@/components/ui/primitives";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export default async function TrainerPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== Role.TRAINER && user.role !== Role.ADMIN) {
    redirect("/dashboard");
  }

  const profile = await prisma.trainerProfile.findFirst({
    where: user.role === Role.TRAINER ? { userId: user.id } : undefined,
    include: {
      schedules: { orderBy: { dayOfWeek: "asc" } },
      bookings: {
        include: { member: { select: { fullName: true, email: true } } },
        orderBy: { sessionStart: "desc" },
        take: 40,
      },
    },
  });

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar
        user={{ id: user.id, fullName: user.fullName, role: user.role }}
      />
      <main id="main-content" className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 space-y-6">
        <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">
          Workspace Personal Trainer
        </h1>
        {!profile ? (
          <Card>
            <p className="text-sm text-slate-600">
              Profil Trainer belum dibuat untuk akun ini. Minta Admin membuat profil trainer melalui Panel Admin.
            </p>
          </Card>
        ) : (
          <TrainerWorkspace
            trainerId={profile.id}
            initialSchedules={profile.schedules.map((s) => ({
              dayOfWeek: s.dayOfWeek,
              startTime: s.startTime,
              endTime: s.endTime,
            }))}
            bookings={profile.bookings.map((b) => ({
              id: b.id,
              memberName: b.member.fullName,
              memberEmail: b.member.email,
              sessionStart: b.sessionStart.toISOString(),
              sessionEnd: b.sessionEnd.toISOString(),
              status: b.status,
              notes: b.notes,
            }))}
          />
        )}
      </main>
    </div>
  );
}

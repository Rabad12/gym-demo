import { Role } from "@prisma/client";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarCheck, ScanLine, Users, Wallet } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { AdminOperations } from "@/components/admin/AdminOperations";
import { AdminTrainerSchedule } from "@/components/admin/AdminTrainerSchedule";
import { AdminTabs } from "@/components/admin/AdminTabs";
import { CashPaymentsPanel } from "@/components/admin/CashPaymentsPanel";
import { RefundDoneButton } from "@/components/admin/RefundDoneButton";
import { Card } from "@/components/ui/primitives";
import { getCurrentUser } from "@/lib/auth";
import { isRefundableCancel } from "@/lib/booking";
import { CANCEL_REFUND_HOURS } from "@/lib/env";
import { cashRequestRows, listOpenCashRequests } from "@/lib/payment/cash";
import { prisma } from "@/lib/prisma";
import { formatJakartaDateTime, startOfJakartaDay } from "@/lib/timezone";
import { formatRupiah } from "@/lib/utils";

export const dynamic = "force-dynamic";

const USER_PAGE_SIZE = 20;

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; role?: string; page?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/auth/signout");
  if (user.role !== Role.ADMIN) redirect("/dashboard");
  if (user.mfaPending) redirect("/mfa");

  const now = new Date();
  const startOfDay = startOfJakartaDay(now);

  const [
    activeMembersCount,
    todayCheckInsCount,
    paidRevenueAgg,
    confirmedBookingsCount,
    plans,
    contents,
    trainerRows,
    refunds,
    cashRequests,
  ] = await Promise.all([
    prisma.userMembership.count({
      where: { status: "ACTIVE", endDate: { gte: now } },
    }),
    prisma.attendance.count({
      where: { status: "GRANTED", checkInTime: { gte: startOfDay } },
    }),
    prisma.payment.aggregate({
      where: { status: "PAID" },
      _sum: { amount: true },
    }),
    prisma.trainerBooking.count({
      where: { status: "CONFIRMED" },
    }),
    prisma.membershipPlan.findMany({ orderBy: { price: "asc" } }),
    prisma.landingContent.findMany({ orderBy: { sectionKey: "asc" } }),
    prisma.trainerProfile.findMany({
      where: { user: { deletedAt: null } },
      include: {
        user: { select: { fullName: true, email: true } },
        schedules: { orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }] },
        timeOffs: { where: { endAt: { gt: now } }, orderBy: { startAt: "asc" } },
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.payment.findMany({
      where: { status: "REFUND_NEEDED" },
      include: {
        user: { select: { fullName: true, email: true } },
        trainerBooking: { include: { cancelledBy: { select: { fullName: true, role: true } } } },
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    listOpenCashRequests(now),
  ]);
  const trainers = trainerRows;
  const trainerSchedules = [...trainerRows].sort((a, b) =>
    a.user.fullName.localeCompare(b.user.fullName)
  );

  const sp = await searchParams;
  const role = (["MEMBER", "TRAINER", "ADMIN"] as const).find((r) => r === sp.role);
  const q = (sp.q ?? "").trim().slice(0, 100);
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const userWhere = {
    deletedAt: null,
    ...(role ? { role } : {}),
    ...(q
      ? {
          OR: [
            { fullName: { contains: q, mode: "insensitive" as const } },
            { email: { contains: q, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };
  const [users, userTotal, roleCounts] = await Promise.all([
    prisma.user.findMany({
      where: userWhere,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * USER_PAGE_SIZE,
      take: USER_PAGE_SIZE,
    }),
    prisma.user.count({ where: userWhere }),
    prisma.user.groupBy({ by: ["role"], where: { deletedAt: null }, _count: { _all: true } }),
  ]);
  const counts: Record<string, number> = { ALL: 0, MEMBER: 0, TRAINER: 0, ADMIN: 0 };
  for (const r of roleCounts) {
    counts[r.role] = r._count._all;
    counts.ALL += r._count._all;
  }
  const userPaging = {
    q,
    role: role ?? ("ALL" as const),
    page,
    pageCount: Math.max(1, Math.ceil(userTotal / USER_PAGE_SIZE)),
    counts,
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar
        user={{ id: user.id, fullName: user.fullName, role: user.role }}
      />
      <main id="main-content" className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">
              Panel Operasional Admin
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Ringkasan metrik gym, manajemen paket, konten landing page, dan trainer.
            </p>
          </div>
          <Link
            href="/admin/check-in"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#111312] px-4 py-2 text-sm font-semibold text-[#F6F7F6] hover:bg-[#242826]"
          >
            <ScanLine className="h-4 w-4" aria-hidden="true" />
            Buka Scanner QR Check-in
          </Link>
        </div>

        <AdminTabs active="panel" cashCount={cashRequests.length} />

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Member Aktif</p>
              <Users className="h-5 w-5 text-emerald-700" aria-hidden="true" />
            </div>
            <p className="text-3xl font-extrabold tabular-nums text-slate-900">{activeMembersCount}</p>
          </Card>
          <Card className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Check-in Hari Ini</p>
              <ScanLine className="h-5 w-5 text-emerald-700" aria-hidden="true" />
            </div>
            <p className="text-3xl font-extrabold tabular-nums text-slate-900">{todayCheckInsCount}</p>
          </Card>
          <Card className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Total Pendapatan Lunas</p>
              <Wallet className="h-5 w-5 text-emerald-700" aria-hidden="true" />
            </div>
            <p className="text-2xl font-extrabold tabular-nums text-emerald-700">
              {formatRupiah(Number(paidRevenueAgg._sum.amount ?? 0))}
            </p>
          </Card>
          <Card className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Booking PT Terkonfirmasi</p>
              <CalendarCheck className="h-5 w-5 text-emerald-700" aria-hidden="true" />
            </div>
            <p className="text-3xl font-extrabold tabular-nums text-slate-900">{confirmedBookingsCount}</p>
          </Card>
        </div>

        <CashPaymentsPanel requests={cashRequestRows(cashRequests)} />

        {refunds.length > 0 && (
          <Card className="space-y-3 border-rose-200">
            <h2 className="text-lg font-bold text-rose-700">Perlu refund manual ({refunds.length})</h2>
            <p className="text-sm text-slate-600">
              Pembayaran ini sudah masuk, tapi sesi atau membership-nya dibatalkan atau tidak bisa dipakai. Refund
              lewat dashboard Midtrans atau transfer, lalu klik &ldquo;Sudah direfund&rdquo;.
            </p>
            <ul className="divide-y divide-slate-200 text-sm">
              {refunds.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="font-semibold text-slate-900">
                    {p.user.fullName}{" "}
                    <span className="font-normal text-slate-500">({p.user.email})</span>
                  </span>
                  <span className="text-slate-700">
                    {p.orderId} · {formatRupiah(Number(p.amount))}
                  </span>
                  <RefundDoneButton
                    paymentId={p.id}
                    label={`${p.user.fullName} ${formatRupiah(Number(p.amount))}`}
                  />
                  {p.trainerBooking?.status === "CANCELLED" && (
                    <p className="basis-full text-xs text-slate-600">
                      Sesi {formatJakartaDateTime(p.trainerBooking.sessionStart)} · Dibatalkan{" "}
                      {formatJakartaDateTime(p.trainerBooking.updatedAt)} oleh{" "}
                      {p.trainerBooking.cancelledBy
                        ? `${p.trainerBooking.cancelledBy.fullName} (${p.trainerBooking.cancelledBy.role})`
                        : "sistem atau tidak tercatat"}
                      {p.trainerBooking.cancelReason && ` · Alasan: ${p.trainerBooking.cancelReason}`}
                      {p.trainerBooking.cancelReason &&
                        !isRefundableCancel(p.trainerBooking.sessionStart, p.trainerBooking.updatedAt) && (
                          <strong className="block text-rose-700">
                            Dibatalkan kurang dari {CANCEL_REFUND_HOURS} jam sebelum sesi. Cek alasannya ke member dan
                            trainer sebelum refund.
                          </strong>
                        )}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        )}

        <AdminOperations
          plans={plans.map((p) => ({
            id: p.id,
            name: p.name,
            description: p.description,
            price: Number(p.price),
            durationDays: p.durationDays,
            isActive: p.isActive,
            isPopular: p.isPopular,
          }))}
          contents={contents.map((c) => ({
            sectionKey: c.sectionKey,
            title: c.title,
            subtitle: c.subtitle,
            imageUrl: c.imageUrl,
            isPublished: c.isPublished,
          }))}
          users={users.map((u) => ({
            id: u.id,
            fullName: u.fullName,
            email: u.email,
            role: u.role,
          }))}
          userPaging={userPaging}
          trainers={trainers.map((t) => ({
            id: t.id,
            fullName: t.user.fullName,
            email: t.user.email,
            specialization: t.specialization,
            bio: t.bio,
            hourlyRate: Number(t.hourlyRate),
            photoUrl: t.photoUrl,
            isAvailable: t.isAvailable,
          }))}
        />

        <AdminTrainerSchedule
          trainers={trainerSchedules.map((t) => ({
            id: t.id,
            fullName: t.user.fullName,
            schedules: t.schedules.map((s) => ({
              dayOfWeek: s.dayOfWeek,
              startTime: s.startTime,
              endTime: s.endTime,
            })),
            timeOffs: t.timeOffs.map((o) => ({
              id: o.id,
              startAt: o.startAt.toISOString(),
              endAt: o.endAt.toISOString(),
              reason: o.reason,
            })),
          }))}
        />
      </main>
    </div>
  );
}

import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Shield, Wrench } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { DynamicQrCard } from "@/components/dashboard/DynamicQrCard";
import { MembershipSection } from "@/components/dashboard/MembershipSection";
import { MidtransSnapScript } from "@/components/dashboard/MidtransSnapScript";
import { PaymentWatcher } from "@/components/dashboard/PaymentWatcher";
import { recentlyPaidOrderIds, watchedBookingWhere } from "@/lib/payment-watch";
import { TrainerBookingSection } from "@/components/dashboard/TrainerBookingSection";
import { Badge, Card } from "@/components/ui/primitives";
import { ResponsiveTable } from "@/components/ui/responsive-table";
import { getCurrentUser } from "@/lib/auth";
import { isMembershipCurrentlyActive } from "@/lib/membership";
import { NOTICE_DAYS, memberNotices } from "@/lib/member-notices";
import { BOOKING_PAGE_SIZE, clampPage, pageCountFor } from "@/lib/pagination";
import { isCashRequestOpen } from "@/lib/payment/cash-status";
import { expireUnpaidOrders } from "@/lib/payment/expire";
import { prisma } from "@/lib/prisma";
import {
  formatJakartaDateTime,
  getTodayJakartaDateStr,
  parseJakartaDateTime,
  pickMonth,
  shiftMonth,
} from "@/lib/timezone";
import { AttendanceCalendar } from "@/components/dashboard/AttendanceCalendar";

export const dynamic = "force-dynamic";

const NOTICE_TONE = {
  amber: "rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900",
  emerald: "rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900",
  rose: "rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900",
} as const;

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string; trainer?: string; bookingPage?: string; bulan?: string | string[] }>;
}) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/auth/signout");
  }
  // Trainers are staff: their home is the Booking Trainer page, not the member area.
  if (user.role === "TRAINER") {
    redirect("/trainer");
  }
  if (user.mfaPending) redirect("/mfa");

  const resolvedSearch = await searchParams;
  const now = new Date();
  const todayStr = getTodayJakartaDateStr(now); // "YYYY-MM-DD" in WIB
  const currentMonth = todayStr.slice(0, 7);
  const minMonth = getTodayJakartaDateStr(user.createdAt).slice(0, 7);
  const monthStr = pickMonth(resolvedSearch.bulan, minMonth, currentMonth);

  const [bookingCount] = await Promise.all([
    prisma.trainerBooking.count({ where: { memberId: user.id } }),
    expireUnpaidOrders(now, user.id),
  ]);
  const bookingPageCount = pageCountFor(bookingCount, BOOKING_PAGE_SIZE);
  const bookingPage = clampPage(resolvedSearch.bookingPage, bookingPageCount);

  const noticeSince = new Date(now.getTime() - NOTICE_DAYS * 86_400_000);
  const [plans, memberships, trainers, bookings, watchedBookings, attendances, monthCheckIns, refunds, gymCancels] =
    await Promise.all([
      prisma.membershipPlan.findMany({
        where: { isActive: true },
        orderBy: { price: "asc" },
      }),
      prisma.userMembership.findMany({
        where: { userId: user.id },
        include: {
          plan: true,
          payments: { orderBy: { createdAt: "desc" }, take: 1 },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.trainerProfile.findMany({
        where: { isAvailable: true, user: { deletedAt: null } },
        include: { user: { select: { fullName: true } } },
        orderBy: { createdAt: "asc" },
      }),
      prisma.trainerBooking.findMany({
        where: { memberId: user.id },
        include: {
          trainer: { include: { user: { select: { fullName: true } } } },
          payments: { orderBy: { createdAt: "desc" } },
        },
        orderBy: { createdAt: "desc" },
        skip: (bookingPage - 1) * BOOKING_PAGE_SIZE,
        take: BOOKING_PAGE_SIZE,
      }),
      prisma.trainerBooking.findMany({
        where: watchedBookingWhere(user.id, now),
        select: { status: true, payments: { orderBy: { createdAt: "desc" }, take: 1 } },
      }),
      prisma.attendance.findMany({
        where: { userId: user.id },
        include: { membership: { include: { plan: true } } },
        orderBy: { checkInTime: "desc" },
        take: 15,
      }),
      prisma.attendance.findMany({
        where: {
          userId: user.id,
          status: "GRANTED",
          checkInTime: {
            gte: parseJakartaDateTime(`${monthStr}-01`, "00:00"),
            lt: parseJakartaDateTime(`${shiftMonth(monthStr, 1)}-01`, "00:00"),
          },
        },
        select: { checkInTime: true },
      }),
      prisma.payment.findMany({
        where: {
          userId: user.id,
          OR: [{ status: "REFUND_NEEDED" }, { status: "REFUNDED", updatedAt: { gt: noticeSince } }],
        },
        select: { status: true, amount: true },
        orderBy: { updatedAt: "desc" },
        take: 5,
      }),
      prisma.trainerBooking.findMany({
        where: { memberId: user.id, status: "CANCELLED", cancelReason: { not: null }, updatedAt: { gt: noticeSince } },
        select: { sessionStart: true, cancelReason: true, trainer: { select: { user: { select: { fullName: true } } } } },
        orderBy: { updatedAt: "desc" },
        take: 5,
      }),
    ]);

  const notices = memberNotices({
    refunds: refunds.map((r) => ({ status: r.status, amount: Number(r.amount) })),
    gymCancels: gymCancels.map((c) => ({
      trainerName: c.trainer.user.fullName,
      sessionStart: c.sessionStart,
      cancelReason: c.cancelReason ?? "",
    })),
    memberships,
    now,
  });

  // Orders the member is still paying for.
  const isUnpaidOpen = (p: { status: string; expiresAt: Date | null } | undefined) =>
    p?.status === "UNPAID" && p.expiresAt !== null && p.expiresAt > now;
  const openPayments = [
    ...memberships.filter((m) => m.status === "PENDING" && isUnpaidOpen(m.payments[0])),
    ...watchedBookings.filter((b) => b.status === "PENDING_PAYMENT" && isUnpaidOpen(b.payments[0])),
  ].map((x) => x.payments[0]);
  const openOrderIds = openPayments.map((p) => p.orderId);
  // Sent as time left, not as a clock time, so a wrong clock on the member's device does not matter.
  const nextExpiryMs = openPayments.length
    ? Math.min(...openPayments.map((p) => p.expiresAt!.getTime())) - now.getTime()
    : null;
  const recentPaidOrderIds = recentlyPaidOrderIds(
    [...memberships.map((m) => m.payments[0]), ...watchedBookings.map((b) => b.payments[0])],
    now
  );

  const activeMembership = memberships.find((m) =>
    isMembershipCurrentlyActive(m, now)
  );
  // Progress bar: sisa hari dari total panjang membership (tanggal mulai sampai berakhir).
  const DAY_MS = 86_400_000;
  const membershipStart = activeMembership?.startDate ?? null;
  const membershipEnd = activeMembership?.endDate ?? null;
  const totalDays =
    membershipStart && membershipEnd
      ? Math.round((membershipEnd.getTime() - membershipStart.getTime()) / DAY_MS)
      : 0;
  const daysLeft = membershipEnd
    ? Math.max(0, Math.ceil((membershipEnd.getTime() - now.getTime()) / DAY_MS))
    : 0;

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar
        user={{ id: user.id, fullName: user.fullName, role: user.role }}
      />

      <main
        id="main-content"
        className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 space-y-8"
      >
        {/* Header & Role Quick Actions */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">
              Halo, {user.fullName}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Role akun: <Badge tone="sky">{user.role}</Badge>
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {user.role === "ADMIN" && (
              <>
                <Link
                  href="/admin"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-semibold text-white hover:bg-slate-800"
                >
                  <Wrench className="h-4 w-4" aria-hidden="true" />
                  Panel Admin
                </Link>
                <Link
                  href="/admin/check-in"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
                >
                  <Shield className="h-4 w-4" aria-hidden="true" />
                  Scanner Check-in
                </Link>
              </>
            )}
          </div>
        </div>

        {notices.length > 0 && (
          <Card>
            <h2 className="text-lg font-bold text-slate-900">Pemberitahuan</h2>
            <ul className="mt-3 space-y-2">
              {notices.map((n) => (
                <li key={n.text} className={NOTICE_TONE[n.tone]}>
                  {n.text}
                </li>
              ))}
            </ul>
          </Card>
        )}

        {/* Top Summary Grid */}
        <div className="grid gap-6 lg:grid-cols-3">
          {activeMembership && <DynamicQrCard />}

          <div
            className={
              activeMembership
                ? "lg:col-span-2 space-y-6"
                : "lg:col-span-3 space-y-6"
            }
          >
            <Card>
              <h2 className="text-lg font-bold text-slate-900">
                Status Membership Saat Ini
              </h2>
              {activeMembership ? (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-4 rounded-xl bg-emerald-50 border border-emerald-200 p-4">
                  <div>
                    <p className="text-sm font-bold text-emerald-950">
                      {activeMembership.plan.name}
                    </p>
                    <p className="mt-1 text-xs text-emerald-800">
                      Aktif hingga{" "}
                      {activeMembership.endDate
                        ? formatJakartaDateTime(activeMembership.endDate)
                        : "-"}
                    </p>
                  </div>
                  <Badge tone="emerald">AKTIF</Badge>
                  {totalDays > 0 && (
                    <div className="w-full space-y-2">
                      <div className="flex items-center justify-between text-xs font-semibold text-emerald-950">
                        <span>Sisa Masa Aktif</span>
                        <span className="tabular-nums">
                          {daysLeft} / {totalDays} hari
                        </span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-white">
                        <div
                          className="h-full rounded-full bg-teal-700"
                          style={{ width: `${Math.min(100, (daysLeft / totalDays) * 100)}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="mt-3 rounded-xl bg-amber-50 border border-amber-200 p-4 text-sm text-amber-900">
                  Anda belum memiliki paket membership aktif. Pilih paket di bawah untuk mengaktifkan akses gym dan kartu QR absensi.
                </div>
              )}
            </Card>

            <MembershipSection
              plans={plans.map((p) => ({
                id: p.id,
                name: p.name,
                description: p.description,
                price: Number(p.price),
                durationDays: p.durationDays,
              }))}
              memberships={memberships.map((m) => ({
                id: m.id,
                planName: m.plan.name,
                status: m.status,
                snapshotPrice: Number(m.snapshotPrice),
                startDate: m.startDate?.toISOString() ?? null,
                endDate: m.endDate?.toISOString() ?? null,
                latestPayment: m.payments[0]
                  ? {
                      id: m.payments[0].id,
                      orderId: m.payments[0].orderId,
                      status: m.payments[0].status,
                      amount: Number(m.payments[0].amount),
                      isCash: m.payments[0].paymentMethod === "CASH",
                      cashOpenUntil: isCashRequestOpen(m.payments[0], now)
                        ? m.payments[0].expiresAt!.toISOString()
                        : null,
                      onlineOpenUntil:
                        m.payments[0].status === "UNPAID" &&
                        m.payments[0].paymentMethod !== "CASH" &&
                        m.payments[0].expiresAt &&
                        m.payments[0].expiresAt > now
                          ? m.payments[0].expiresAt.toISOString()
                          : null,
                    }
                  : null,
              }))}
              preselectedPlanId={resolvedSearch.plan}
            />
          </div>
        </div>

        {/* Trainer Booking Section (trainers are redirected above) */}
        <TrainerBookingSection
          trainers={trainers.map((t) => ({
            id: t.id,
            fullName: t.user.fullName,
            specialization: t.specialization,
            hourlyRate: Number(t.hourlyRate),
            photoUrl: t.photoUrl,
          }))}
          bookings={bookings.map((b) => ({
            id: b.id,
            trainerName: b.trainer.user.fullName,
            sessionStart: b.sessionStart.toISOString(),
            sessionEnd: b.sessionEnd.toISOString(),
            status: b.status,
            holdExpiresAt: b.holdExpiresAt?.toISOString() ?? null,
            snapshotHourlyRate: Number(b.snapshotHourlyRate),
            latestOrderId: b.payments[0]?.orderId ?? null,
            hasStarted: b.sessionStart <= now,
            cancelReason: b.cancelReason,
            refund: b.payments.some((p) => p.status === "REFUND_NEEDED")
              ? "PROCESSING"
              : b.payments.some((p) => p.status === "REFUNDED")
                ? "DONE"
                : null,
          }))}
          preselectedTrainerId={resolvedSearch.trainer}
          hasMembership={Boolean(activeMembership)}
          page={bookingPage}
          pageCount={bookingPageCount}
        />

        <MidtransSnapScript nonce={(await headers()).get("x-nonce") ?? undefined} />
        <PaymentWatcher orderIds={openOrderIds} recentPaidOrderIds={recentPaidOrderIds} nextExpiryMs={nextExpiryMs} />

        <AttendanceCalendar
          month={monthStr}
          today={monthStr === currentMonth ? Number(todayStr.slice(8)) : null}
          prevMonth={monthStr === minMonth ? null : shiftMonth(monthStr, -1)}
          nextMonth={monthStr === currentMonth ? null : shiftMonth(monthStr, 1)}
          visitedDays={monthCheckIns.map((a) =>
            Number(getTodayJakartaDateStr(a.checkInTime).slice(8))
          )}
        />

        {/* Attendance History */}
        <section aria-labelledby="attendance-table-caption">
          <ResponsiveTable
            caption="Riwayat Absensi Check-in Terakhir"
            captionId="attendance-table-caption"
            emptyMessage="Belum ada riwayat absensi."
            rows={attendances.map((a) => ({
              id: a.id,
              checkInTime: formatJakartaDateTime(a.checkInTime),
              checkOutTime: a.checkOutTime
                ? formatJakartaDateTime(a.checkOutTime)
                : "Belum check-out",
              planName: a.membership?.plan.name ?? "-",
              status: a.status,
              reason: a.denialReason ?? "-",
            }))}
            getRowKey={(row) => row.id}
            columns={[
              {
                key: "checkInTime",
                header: "Waktu Masuk (WIB)",
                isRowHeader: true,
                render: (r) => r.checkInTime,
              },
              {
                key: "checkOutTime",
                header: "Waktu Keluar",
                render: (r) => r.checkOutTime,
              },
              {
                key: "planName",
                header: "Paket",
                render: (r) => r.planName,
              },
              {
                key: "status",
                header: "Status",
                render: (r) => (
                  <Badge tone={r.status === "GRANTED" ? "emerald" : "rose"}>
                    {r.status}
                  </Badge>
                ),
              },
              {
                key: "reason",
                header: "Keterangan",
                render: (r) => r.reason,
              },
            ]}
          />
        </section>
      </main>
    </div>
  );
}

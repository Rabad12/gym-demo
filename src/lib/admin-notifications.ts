import { prisma } from "./prisma";
import { formatJakartaDateTime } from "./timezone";
import { formatRupiah } from "./utils";

export interface AdminNotification {
  id: string;
  kind: "PAYMENT" | "REFUND_NEEDED";
  at: string;
  text: string;
  unseen: boolean;
}

const WINDOW_MS = 7 * 86_400_000;
const MAX_ITEMS = 20;

/**
 * Built from payments and bookings on every call, so no event can be missed by a
 * code path that forgot to write a notification row. Always the last 7 days;
 * seenAt only decides what counts as unseen.
 */
export async function getAdminNotifications(
  seenAt: Date | null,
  now: Date = new Date()
): Promise<{ unseen: number; items: AdminNotification[] }> {
  const since = new Date(now.getTime() - WINDOW_MS);

  const [payments, refunds] = await Promise.all([
    prisma.payment.findMany({
      where: { status: "PAID", paidAt: { gte: since } },
      orderBy: { paidAt: "desc" },
      take: 50,
      select: {
        id: true,
        amount: true,
        paidAt: true,
        user: { select: { fullName: true } },
        userMembership: { select: { plan: { select: { name: true } } } },
        trainerBooking: {
          select: { sessionStart: true, trainer: { select: { user: { select: { fullName: true } } } } },
        },
      },
    }),
    prisma.trainerBooking.findMany({
      where: {
        status: "CANCELLED",
        payments: { some: { status: "PAID" } },
        // A payment can land after the hold already cancelled the booking.
        OR: [
          { updatedAt: { gte: since } },
          { payments: { some: { status: "PAID", paidAt: { gte: since } } } },
        ],
      },
      take: 50,
      select: {
        id: true,
        updatedAt: true,
        sessionStart: true,
        member: { select: { fullName: true } },
        trainer: { select: { user: { select: { fullName: true } } } },
        payments: { where: { status: "PAID" }, select: { paidAt: true } },
      },
    }),
  ]);

  const items: Omit<AdminNotification, "unseen">[] = [
    ...payments.map((p) => ({
      id: `pay:${p.id}`,
      kind: "PAYMENT" as const,
      at: (p.paidAt ?? now).toISOString(),
      text: p.trainerBooking
        ? `${p.user.fullName} membayar sesi dengan ${p.trainerBooking.trainer.user.fullName} · ${formatJakartaDateTime(p.trainerBooking.sessionStart)}`
        : `${p.user.fullName} membayar ${p.userMembership?.plan.name ?? "membership"} · ${formatRupiah(Number(p.amount))}`,
    })),
    ...refunds.map((b) => {
      const times = [b.updatedAt, ...b.payments.map((p) => p.paidAt)].filter((d): d is Date => d !== null);
      const at = new Date(Math.max(...times.map((d) => d.getTime())));
      return {
        id: `refund:${b.id}`,
        kind: "REFUND_NEEDED" as const,
        at: at.toISOString(),
        text: `Sesi ${b.member.fullName} × ${b.trainer.user.fullName} ${formatJakartaDateTime(b.sessionStart)} dibatalkan, perlu refund`,
      };
    }),
  ];

  const cutoff = (seenAt ?? since).toISOString();
  const all = items
    .sort((a, b) => b.at.localeCompare(a.at))
    .map((item) => ({ ...item, unseen: item.at > cutoff }));

  return { unseen: all.filter((i) => i.unseen).length, items: all.slice(0, MAX_ITEMS) };
}

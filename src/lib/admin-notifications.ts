import { REVERSED_STATUSES } from "./payment/types";
import { prisma } from "./prisma";
import { formatJakartaDateTime } from "./timezone";
import { formatRupiah } from "./utils";

export interface AdminNotification {
  id: string;
  kind: "PAYMENT" | "REFUND_NEEDED" | "REVERSED";
  at: string;
  text: string;
  unseen: boolean;
}

const WINDOW_MS = 7 * 86_400_000;
const MAX_ITEMS = 20;

const paymentSelect = {
  id: true,
  amount: true,
  status: true,
  paidAt: true,
  updatedAt: true,
  user: { select: { fullName: true } },
  userMembership: { select: { plan: { select: { name: true } } } },
  trainerBooking: {
    select: { sessionStart: true, trainer: { select: { user: { select: { fullName: true } } } } },
  },
} as const;

/**
 * Built from payments on every call, so no event can be missed by a
 * code path that forgot to write a notification row. Always the last 7 days;
 * seenAt only decides what counts as unseen.
 */
export async function getAdminNotifications(
  seenAt: Date | null,
  now: Date = new Date()
): Promise<{ unseen: number; items: AdminNotification[] }> {
  const since = new Date(now.getTime() - WINDOW_MS);

  const [paid, refunds, reversed] = await Promise.all([
    prisma.payment.findMany({
      where: { status: "PAID", paidAt: { gte: since } },
      orderBy: { paidAt: "desc" },
      take: 50,
      select: paymentSelect,
    }),
    // Same status the admin page's "Perlu refund manual" list reads.
    prisma.payment.findMany({
      where: { status: "REFUND_NEEDED", updatedAt: { gte: since } },
      orderBy: { updatedAt: "desc" },
      take: 50,
      select: paymentSelect,
    }),
    prisma.payment.findMany({
      where: {
        updatedAt: { gte: since },
        OR: REVERSED_STATUSES.map((s) => ({ rawPayload: { path: ["transaction_status"], equals: s } })),
      },
      orderBy: { updatedAt: "desc" },
      take: 50,
      select: paymentSelect,
    }),
  ]);

  const items: Omit<AdminNotification, "unseen">[] = [
    ...paid.map((p) => ({
      id: `pay:${p.id}`,
      kind: "PAYMENT" as const,
      at: (p.paidAt ?? now).toISOString(),
      text: p.trainerBooking
        ? `${p.user.fullName} membayar sesi dengan ${p.trainerBooking.trainer.user.fullName} · ${formatJakartaDateTime(p.trainerBooking.sessionStart)}`
        : `${p.user.fullName} membayar ${p.userMembership?.plan.name ?? "membership"} · ${formatRupiah(Number(p.amount))}`,
    })),
    ...refunds.map((p) => ({
      id: `refund:${p.id}`,
      kind: "REFUND_NEEDED" as const,
      at: p.updatedAt.toISOString(),
      text: p.trainerBooking
        ? `Sesi ${p.user.fullName} × ${p.trainerBooking.trainer.user.fullName} ${formatJakartaDateTime(p.trainerBooking.sessionStart)} tidak bisa dipakai, perlu refund`
        : `Pembayaran ${p.userMembership?.plan.name ?? "membership"} dari ${p.user.fullName} tidak bisa dipakai, perlu refund`,
    })),
    ...reversed.map((p) => ({
      id: `reversed:${p.id}`,
      kind: "REVERSED" as const,
      at: p.updatedAt.toISOString(),
      text:
        p.status === "REFUNDED"
          ? `Uang ${p.user.fullName} ${formatRupiah(Number(p.amount))} ditarik kembali lewat Midtrans. Membership atau sesinya dihentikan.`
          : `Sebagian uang ${p.user.fullName} (dari ${formatRupiah(Number(p.amount))}) ditarik kembali lewat Midtrans. Cek di dashboard Midtrans.`,
    })),
  ];

  const cutoff = (seenAt ?? since).toISOString();
  const all = items
    .sort((a, b) => b.at.localeCompare(a.at))
    .map((item) => ({ ...item, unseen: item.at > cutoff }));

  return { unseen: all.filter((i) => i.unseen).length, items: all.slice(0, MAX_ITEMS) };
}

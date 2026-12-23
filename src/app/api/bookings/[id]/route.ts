import { Role } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-response";
import { requireUser } from "@/lib/auth";
import { isRefundableCancel } from "@/lib/booking";
import { ClientError } from "@/lib/errors";
import { closeOpenBookingPayments } from "@/lib/payment/cancel-online";
import { prisma } from "@/lib/prisma";

const updateBookingSchema = z.object({
  status: z.enum(["COMPLETED", "CANCELLED"]),
  reason: z.string().trim().max(300).optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireUser();
    const { id } = await context.params;
    const { status, reason } = updateBookingSchema.parse(await req.json());

    const booking = await prisma.trainerBooking.findUnique({
      where: { id },
      include: { trainer: true },
    });

    if (!booking) {
      return NextResponse.json(
        { error: "Booking tidak ditemukan." },
        { status: 404 }
      );
    }

    const isTrainerOwner = booking.trainer.userId === actor.id;
    const isMemberOwner = booking.memberId === actor.id;
    const isAdmin = actor.role === Role.ADMIN;

    if (status === "COMPLETED" && !isAdmin && !isTrainerOwner) {
      return NextResponse.json(
        { error: "Hanya trainer atau admin yang dapat menyelesaikan sesi." },
        { status: 403 }
      );
    }

    if (
      status === "CANCELLED" &&
      !isAdmin &&
      !isTrainerOwner &&
      !isMemberOwner
    ) {
      return NextResponse.json(
        { error: "Anda tidak memiliki izin membatalkan booking ini." },
        { status: 403 }
      );
    }

    if (status === "COMPLETED" && booking.status !== "CONFIRMED") {
      return NextResponse.json(
        { error: "Hanya booking berstatus CONFIRMED yang dapat diselesaikan." },
        { status: 400 }
      );
    }

    if (status === "COMPLETED" && booking.sessionEnd > new Date()) {
      return NextResponse.json(
        { error: "Sesi belum berakhir, jadi belum bisa ditandai selesai." },
        { status: 400 }
      );
    }

    if (status === "CANCELLED" && !["PENDING_PAYMENT", "CONFIRMED"].includes(booking.status)) {
      return NextResponse.json(
        { error: "Sesi yang sudah selesai atau dibatalkan tidak dapat dibatalkan lagi." },
        { status: 400 }
      );
    }

    const isPaid = booking.status === "CONFIRMED";

    // After the start only an admin can still call a session off (e.g. the trainer never came).
    if (
      status === "CANCELLED" &&
      isPaid &&
      booking.sessionStart <= new Date() &&
      (isMemberOwner || !isAdmin)
    ) {
      return NextResponse.json(
        { error: "Sesi sudah dimulai, jadi tidak bisa dibatalkan. Hubungi admin." },
        { status: 400 }
      );
    }

    // Whoever booked the session follows the member rules, also when that account is an admin.
    const byStaff = status === "CANCELLED" && !isMemberOwner;
    if (byStaff && (reason?.length ?? 0) < 3) {
      return NextResponse.json(
        { error: "Isi alasan pembatalan (minimal 3 huruf). Member akan melihatnya." },
        { status: 400 }
      );
    }
    const refundDue =
      status === "CANCELLED" && isPaid && (byStaff || isRefundableCancel(booking.sessionStart));

    const unpaidCancel = status === "CANCELLED" && booking.status === "PENDING_PAYMENT";
    // Strict: if Midtrans will not void the order, the cancel is refused and nothing changes.
    if (unpaidCancel) await closeOpenBookingPayments(id, new Date());

    const refund = await prisma.$transaction(async (tx) => {
      // Conditional on the status we checked, so a payment or second click in between cannot be overwritten.
      const { count } = await tx.trainerBooking.updateMany({
        where: { id, status: booking.status },
        data: {
          status,
          ...(status === "CANCELLED" ? { cancelledById: actor.id } : {}),
          ...(byStaff ? { cancelReason: reason } : {}),
          // No hold left marks a cancel by a person, so a late payment is refunded, not revived.
          ...(unpaidCancel ? { holdExpiresAt: null } : {}),
        },
      });
      if (count === 0) {
        throw new ClientError("Status sesi baru saja berubah. Muat ulang halaman.", 409);
      }
      if (unpaidCancel) {
        await tx.payment.updateMany({
          where: { trainerBookingId: id, status: "UNPAID" },
          data: { status: "EXPIRED" },
        });
      }
      if (!refundDue) return false;
      const flagged = await tx.payment.updateMany({
        where: { trainerBookingId: id, status: "PAID" },
        data: { status: "REFUND_NEEDED" },
      });
      return flagged.count > 0;
    });

    return NextResponse.json({ ok: true, refund });
  } catch (err) {
    return handleApiError(err);
  }
}

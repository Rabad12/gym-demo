import { Role } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-response";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const updateBookingSchema = z.object({
  status: z.enum(["COMPLETED", "CANCELLED"]),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const actor = await requireUser();
    const { id } = await context.params;
    const { status } = updateBookingSchema.parse(await req.json());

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

    // A paid session needs a refund decision, so only the trainer or an admin may cancel it.
    if (
      status === "CANCELLED" &&
      booking.status === "CONFIRMED" &&
      !isAdmin &&
      !isTrainerOwner
    ) {
      return NextResponse.json(
        {
          error:
            "Sesi ini sudah dibayar. Hubungi admin untuk pembatalan dan pengembalian dana.",
        },
        { status: 403 }
      );
    }

    if (status === "CANCELLED" && booking.status === "COMPLETED") {
      return NextResponse.json(
        { error: "Sesi yang sudah selesai tidak dapat dibatalkan." },
        { status: 400 }
      );
    }

    const updated = await prisma.trainerBooking.update({
      where: { id },
      data: { status },
    });

    return NextResponse.json({ booking: updated });
  } catch (err) {
    return handleApiError(err);
  }
}

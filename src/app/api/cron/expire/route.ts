import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { expireUnpaidOrders } from "@/lib/payment/expire";
import { prisma } from "@/lib/prisma";

export async function GET(req: Request) {
  try {
    const cronSecret = process.env.CRON_SECRET;
    // In production the endpoint must never be open: no secret configured means no cron.
    if (!cronSecret && process.env.NODE_ENV === "production") {
      return NextResponse.json({ error: "Cron tidak dikonfigurasi." }, { status: 500 });
    }
    if (cronSecret && req.headers.get("authorization") !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const now = new Date();

    const [expiredMemberships, unpaid] = await Promise.all([
      prisma.userMembership.updateMany({
        where: {
          status: "ACTIVE",
          endDate: { lt: now },
        },
        data: { status: "EXPIRED" },
      }),
      expireUnpaidOrders(now),
    ]);

    return NextResponse.json({
      ok: true,
      executedAt: now.toISOString(),
      expiredMemberships: expiredMemberships.count,
      ...unpaid,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

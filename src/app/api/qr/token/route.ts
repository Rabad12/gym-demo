import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { requireUser } from "@/lib/auth";
import { signAttendanceQrToken } from "@/lib/qr";

export async function GET() {
  try {
    const user = await requireUser();
    const { token, expiresAt, ttlSeconds } = await signAttendanceQrToken({
      userId: user.id,
    });

    return NextResponse.json({
      token,
      expiresAt: expiresAt.toISOString(),
      ttlSeconds,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

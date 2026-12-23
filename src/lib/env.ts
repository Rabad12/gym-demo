export const GYM_TIMEZONE = "Asia/Jakarta";
export const QR_TOKEN_TTL_SECONDS = 60;
export const BOOKING_HOLD_MINUTES = 15;
// Unpaid sessions one member may hold at once, so nobody can block a trainer's calendar for free.
export const MAX_UNPAID_BOOKINGS = 3;
// Unpaid sessions one member may start in 24 hours, so holds cannot be repeated all day.
export const MAX_UNPAID_BOOKINGS_PER_DAY = 6;
export const BOOKING_MIN_LEAD_HOURS = 3;
export const BOOKING_MAX_DAYS = 14;
export const CANCEL_REFUND_HOURS = 12;
// How long a member has to pay an order. Midtrans expires its page after the same time.
export const PAYMENT_WINDOW_MINUTES = 15;
// How long an admin has to accept a cash request.
export const CASH_REQUEST_MINUTES = 15;

// Marks orders paid without Midtrans. Off unless asked for: with a shared database it activates real memberships.
export const PAYMENT_SIMULATION =
  process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_PAYMENT_SIMULATION === "true";

export function getRequiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Environment variable ${name} belum dikonfigurasi.`);
  }
  return value;
}

export function getQrJwtSecret(): Uint8Array {
  const secret =
    process.env.QR_JWT_SECRET ??
    (process.env.NODE_ENV !== "production"
      ? "dev-only-qr-jwt-secret-change-me-in-production-32chars"
      : undefined);

  if (!secret || secret.length < 32) {
    throw new Error(
      "QR_JWT_SECRET wajib dikonfigurasi minimal 32 karakter."
    );
  }

  return new TextEncoder().encode(secret);
}

export const GYM_TIMEZONE = "Asia/Jakarta";
export const QR_TOKEN_TTL_SECONDS = 60;
export const BOOKING_HOLD_MINUTES = 15;
// How long a member has to pay an order. Midtrans expires its page after the same time.
export const PAYMENT_WINDOW_MINUTES = 15;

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

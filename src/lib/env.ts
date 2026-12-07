export const GYM_TIMEZONE = "Asia/Jakarta";
export const GYM_UTC_OFFSET_HOURS = 7;
export const QR_TOKEN_TTL_SECONDS = 60;
export const BOOKING_HOLD_MINUTES = 15;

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

export function getAppBaseUrl(): string {
  return process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
}

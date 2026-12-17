import type { PaymentStatus } from "@prisma/client";

export function isCashRequestOpen(
  p: { paymentMethod: string | null; status: PaymentStatus; expiresAt: Date | null },
  now: Date
): boolean {
  return p.paymentMethod === "CASH" && p.status === "UNPAID" && p.expiresAt !== null && p.expiresAt > now;
}

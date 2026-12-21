import { formatJakartaDateTime } from "./timezone";
import { formatRupiah } from "./utils";

export interface MemberNotice {
  tone: "amber" | "emerald" | "rose";
  text: string;
}

const DAY_MS = 86_400_000;
export const NOTICE_DAYS = 7;

/**
 * What the member should hear about when they open the dashboard. There is no email, so this is
 * where refunds, sessions the gym called off and a membership about to end are announced.
 */
export function memberNotices(input: {
  refunds: { status: string; amount: number }[];
  gymCancels: { trainerName: string; sessionStart: Date; cancelReason: string }[];
  memberships: { status: string; endDate: Date | null }[];
  now: Date;
}): MemberNotice[] {
  const notices: MemberNotice[] = [];

  for (const r of input.refunds) {
    notices.push(
      r.status === "REFUND_NEEDED"
        ? { tone: "amber", text: `Refund ${formatRupiah(r.amount)} sedang diproses admin.` }
        : { tone: "emerald", text: `Refund ${formatRupiah(r.amount)} sudah dikembalikan.` }
    );
  }

  for (const c of input.gymCancels) {
    notices.push({
      tone: "rose",
      text: `Sesi dengan ${c.trainerName} pada ${formatJakartaDateTime(c.sessionStart)} dibatalkan pihak gym: ${c.cancelReason}`,
    });
  }

  // A renewal is stacked after the current end date, so the last end date is what counts.
  const lastEnd = Math.max(
    0,
    ...input.memberships
      .filter((m) => m.status === "ACTIVE" && m.endDate && m.endDate > input.now)
      .map((m) => m.endDate!.getTime())
  );
  const daysLeft = Math.ceil((lastEnd - input.now.getTime()) / DAY_MS);
  if (lastEnd > 0 && daysLeft <= NOTICE_DAYS) {
    notices.push({ tone: "amber", text: `Membership kamu habis dalam ${daysLeft} hari. Perpanjang supaya tetap bisa masuk gym.` });
  }

  return notices;
}

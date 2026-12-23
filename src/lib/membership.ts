import type { MembershipStatus, Prisma } from "@prisma/client";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface MembershipValidityInput {
  status: MembershipStatus;
  startDate: Date | null;
  endDate: Date | null;
}

/**
 * PRD Epic 3 FR-3.4: Real-time active check regardless of daily cron lag.
 */
export function isMembershipCurrentlyActive(
  membership: MembershipValidityInput,
  now: Date = new Date()
): boolean {
  if (membership.status !== "ACTIVE") return false;
  if (!membership.startDate || !membership.endDate) return false;
  return (
    membership.startDate.getTime() <= now.getTime() &&
    membership.endDate.getTime() >= now.getTime()
  );
}

/** The same rule as isMembershipCurrentlyActive, as a database filter. */
export function activeMembershipWhere(now: Date) {
  return {
    status: "ACTIVE",
    startDate: { lte: now },
    endDate: { gte: now },
  } satisfies Prisma.UserMembershipWhereInput;
}

/**
 * PRD Epic 3 FR-3.3: Stacks new membership period onto the latest active endDate
 * if one is still valid in the future; otherwise starts from now.
 */
export function computeMembershipPeriod(options: {
  existingActiveEndDate?: Date | null;
  durationDays: number;
  now?: Date;
}): { startDate: Date; endDate: Date } {
  const now = options.now ?? new Date();
  if (options.durationDays <= 0) {
    throw new Error("durationDays harus lebih besar dari 0.");
  }

  const startDate =
    options.existingActiveEndDate &&
    options.existingActiveEndDate.getTime() > now.getTime()
      ? new Date(options.existingActiveEndDate.getTime())
      : new Date(now.getTime());

  const endDate = new Date(
    startDate.getTime() + options.durationDays * MS_PER_DAY
  );

  return { startDate, endDate };
}

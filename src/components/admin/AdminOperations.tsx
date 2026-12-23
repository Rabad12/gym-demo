"use client";

import { AdminLanding } from "@/components/admin/AdminLanding";
import { AdminPlans } from "@/components/admin/AdminPlans";
import { AdminTrainers } from "@/components/admin/AdminTrainers";
import { AdminUsers } from "@/components/admin/AdminUsers";
import type { AdminLandingRow, AdminPlanRow, AdminTrainerRow, AdminUserPaging, AdminUserRow } from "@/components/admin/admin-types";

export type { AdminLandingRow, AdminPlanRow, AdminTrainerRow, AdminUserPaging, AdminUserRow } from "@/components/admin/admin-types";

// Each section owns its own busy state and notice, so one section never blocks or reports for another.
export function AdminOperations({
  plans,
  contents,
  users,
  userPaging,
  trainers,
}: {
  plans: AdminPlanRow[];
  contents: AdminLandingRow[];
  users: AdminUserRow[];
  userPaging: AdminUserPaging;
  trainers: AdminTrainerRow[];
}) {
  return (
    <div className="space-y-8">
      <div className="grid gap-6 lg:grid-cols-2">
        <AdminPlans plans={plans} />
        <AdminLanding contents={contents} />
      </div>
      <AdminTrainers trainers={trainers} />
      <AdminUsers users={users} userPaging={userPaging} />
    </div>
  );
}

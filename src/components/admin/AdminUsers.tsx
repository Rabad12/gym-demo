import Link from "next/link";
import { Search } from "lucide-react";
import { Badge, Card, Input } from "@/components/ui/primitives";
import type { AdminUserPaging, AdminUserRow } from "@/components/admin/admin-types";

const ROLE_FILTERS = [
  { value: "ALL", label: "Semua" },
  { value: "MEMBER", label: "Member" },
  { value: "TRAINER", label: "Trainer" },
  { value: "ADMIN", label: "Admin" },
] as const;

export function AdminUsers({ users, userPaging }: { users: AdminUserRow[]; userPaging: AdminUserPaging }) {
  // Search and role filter live in the URL, so the server does the filtering and paging.
  function userHref(next: { role?: string; page?: number }) {
    const params = new URLSearchParams();
    const role = next.role ?? userPaging.role;
    if (role !== "ALL") params.set("role", role);
    if (userPaging.q) params.set("q", userPaging.q);
    if (next.page && next.page > 1) params.set("page", String(next.page));
    const query = params.toString();
    return query ? `/admin?${query}` : "/admin";
  }

  return (
      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-slate-900">Daftar Pengguna</h2>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter role">
            {ROLE_FILTERS.map((r) => {
              const active = userPaging.role === r.value;
              return (
                <Link
                  key={r.value}
                  href={userHref({ role: r.value })}
                  scroll={false}
                  aria-current={active ? "true" : undefined}
                  className={`inline-flex min-h-[36px] items-center rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                    active
                      ? "border-slate-900 bg-slate-900 text-white"
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {r.label} ({userPaging.counts[r.value] ?? 0})
                </Link>
              );
            })}
          </div>
        </div>

        <form action="/admin" method="get" role="search" className="relative max-w-sm">
          {userPaging.role !== "ALL" && <input type="hidden" name="role" value={userPaging.role} />}
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <Input
            key={`${userPaging.role}-${userPaging.q}`}
            type="search"
            name="q"
            aria-label="Cari pengguna"
            placeholder="Cari nama atau email..."
            defaultValue={userPaging.q}
            className="pl-9"
          />
        </form>

        {users.length === 0 ? (
          <p className="text-sm text-slate-500">Tidak ada pengguna yang cocok.</p>
        ) : (
          <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200">
            {users.map((u) => (
              <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-3 text-sm">
                <div className="min-w-0">
                  <span className="font-bold text-slate-900">{u.fullName}</span>{" "}
                  <Badge tone={u.role === "TRAINER" ? "emerald" : u.role === "ADMIN" ? "amber" : "sky"}>
                    {u.role}
                  </Badge>
                  <p className="truncate text-xs text-slate-500">{u.email}</p>
                </div>
              </li>
            ))}
          </ul>
        )}

        {userPaging.pageCount > 1 && (
          <nav aria-label="Halaman pengguna" className="flex items-center justify-between gap-3 text-sm">
            {userPaging.page > 1 ? (
              <Link href={userHref({ page: userPaging.page - 1 })} scroll={false} className="font-semibold text-slate-700 hover:underline">
                ← Sebelumnya
              </Link>
            ) : (
              <span />
            )}
            <span className="text-slate-500">
              Halaman {userPaging.page} dari {userPaging.pageCount}
            </span>
            {userPaging.page < userPaging.pageCount ? (
              <Link href={userHref({ page: userPaging.page + 1 })} scroll={false} className="font-semibold text-slate-700 hover:underline">
                Berikutnya →
              </Link>
            ) : (
              <span />
            )}
          </nav>
        )}
      </Card>
  );
}

"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarCheck,
  Dumbbell,
  LogOut,
  QrCode,
  User as UserIcon,
  Wrench,
} from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { AdminNotificationBell } from "./AdminNotificationBell";
import { Button } from "./ui/primitives";

export interface NavUserSummary {
  id: string;
  fullName: string;
  role: "MEMBER" | "TRAINER" | "ADMIN";
}

export function Navbar({ user }: { user: NavUserSummary | null }) {
  const router = useRouter();

  async function handleLogout() {
    try {
      const supabase = createSupabaseBrowserClient();
      await supabase.auth.signOut();
    } catch {
      // Ignore if env not configured during static preview
    }
    router.push("/login");
    router.refresh();
  }

  return (
    <header className="sticky top-0 z-40 bg-slate-900 text-white backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
        <Link
          href="/"
          className="flex items-center gap-2 text-lg font-extrabold tracking-tight text-white"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-slate-900">
            <Dumbbell className="h-5 w-5" aria-hidden="true" />
          </span>
          <span>Apex Gym</span>
        </Link>

        <nav aria-label="Utama" className="flex items-center gap-2 sm:gap-4">
          <Link
            href="/#paket"
            className="hidden sm:inline-block rounded-lg px-3 py-2 text-sm font-medium text-slate-200 hover:bg-white/10"
          >
            Paket
          </Link>
          <Link
            href="/#trainer"
            className="hidden sm:inline-block rounded-lg px-3 py-2 text-sm font-medium text-slate-200 hover:bg-white/10"
          >
            Trainer
          </Link>

          {user ? (
            <>
              {user.role === "ADMIN" && <AdminNotificationBell />}
              {user.role === "ADMIN" && (
                <Link
                  href="/admin"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-slate-900 hover:bg-emerald-700"
                >
                  <Wrench className="h-4 w-4" aria-hidden="true" />
                  <span>Panel Admin</span>
                </Link>
              )}
              {user.role === "TRAINER" && (
                <Link
                  href="/trainer"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-slate-900 hover:bg-emerald-700"
                >
                  <CalendarCheck className="h-4 w-4" aria-hidden="true" />
                  <span>Workspace Trainer</span>
                </Link>
              )}
              {user.role === "MEMBER" && (
                <Link
                  href="/dashboard"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-200"
                >
                  <UserIcon className="h-4 w-4" aria-hidden="true" />
                  <span>Dashboard</span>
                </Link>
              )}
              {user.role === "ADMIN" && (
                <Link
                  href="/admin/check-in"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-slate-900 hover:bg-emerald-700"
                >
                  <QrCode className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden sm:inline">Scanner QR</span>
                </Link>
              )}
              <Button
                variant="outline"
                onClick={handleLogout}
                aria-label="Keluar dari akun"
                className="min-h-[40px] px-3"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span className="hidden md:inline">Keluar</span>
              </Button>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className="inline-flex min-h-[40px] items-center rounded-lg border border-slate-600 bg-transparent px-3.5 py-2 text-sm font-semibold text-white hover:bg-white/10"
              >
                Masuk
              </Link>
              <Link
                href="/register"
                className="inline-flex min-h-[40px] items-center rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-slate-900 hover:bg-emerald-700"
              >
                Daftar Member
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}

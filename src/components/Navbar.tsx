"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarCheck,
  Dumbbell,
  LogOut,
  QrCode,
  Sparkles,
  X,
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

const LANDING_LINKS = [
  { href: "/#cara-kerja", label: "Cara Kerja" },
  { href: "/#paket", label: "Paket" },
  { href: "/#fasilitas", label: "Fasilitas" },
  { href: "/#trainer", label: "Trainer" },
  { href: "/#jadwal", label: "Jadwal" },
  { href: "/#faq", label: "FAQ" },
];

export function Navbar({
  user,
  landingNav = false,
  promoTitle,
}: {
  user: NavUserSummary | null;
  landingNav?: boolean;
  promoTitle?: string | null;
}) {
  const router = useRouter();
  const [compact, setCompact] = useState(false);
  const [promoClosed, setPromoClosed] = useState(false);

  useEffect(() => {
    const onScroll = () => setCompact(window.scrollY > 80);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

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
    <header
      className={`sticky top-0 z-40 text-[#F6F7F6] transition-all duration-300 ${
        compact ? "bg-transparent" : "bg-[#0D0F0E] border-b border-white/15"
      }`}
    >
      <div
        className={`mx-auto flex items-center justify-between gap-4 sm:gap-6 px-4 sm:px-8 transition-all duration-300 ${
          compact
            ? "mt-3 h-14 w-[calc(100%-2rem)] max-w-5xl rounded-full border-2 border-white/40 bg-[#0D0F0E] shadow-lg [&_a]:py-1 [&_a]:text-xs [&_button]:px-3 [&_button]:py-1 [&_button]:text-xs"
            : `h-16 ${landingNav ? "max-w-7xl" : "max-w-6xl"}`
        }`}
      >
        <Link
          href="/"
          className="flex items-center gap-2 text-lg font-semibold tracking-tight text-[#F6F7F6] shrink-0"
        >
          <span className={`inline-flex items-center justify-center rounded-lg bg-[#C8F904] text-[#111312] transition-all duration-300 ${compact ? "h-8 w-8" : "h-9 w-9"}`}>
            <Dumbbell className="h-5 w-5" aria-hidden="true" />
          </span>
          <span>Apex Gym</span>
        </Link>

        {landingNav && (
          <nav
            aria-label="Navigasi utama"
            className={`${
              user ? "hidden lg:flex" : "hidden md:flex"
            } items-center gap-6 xl:gap-8`}
          >
            {LANDING_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="text-sm font-semibold text-[#F6F7F6]/80 hover:text-[#C8F904] transition-colors"
              >
                {item.label}
              </Link>
            ))}
          </nav>
        )}

        <nav
          aria-label="Aksi akun"
          className="flex items-center gap-2 sm:gap-3"
        >
          {!landingNav && (
            <>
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
            </>
          )}

          {user ? (
            <>
              {user.role === "ADMIN" && <AdminNotificationBell />}
              {user.role === "ADMIN" && (
                <Link
                  href="/admin"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#C8F904] px-3.5 py-2 text-sm font-semibold text-[#111312] hover:bg-[#C8F904]/90 transition-colors"
                >
                  <Wrench className="h-4 w-4" aria-hidden="true" />
                  <span>Panel Admin</span>
                </Link>
              )}
              {user.role === "TRAINER" && (
                <Link
                  href="/trainer"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#C8F904] px-3.5 py-2 text-sm font-semibold text-[#111312] hover:bg-[#C8F904]/90 transition-colors"
                >
                  <CalendarCheck className="h-4 w-4" aria-hidden="true" />
                  <span>Workspace Trainer</span>
                </Link>
              )}
              {user.role === "MEMBER" && (
                <Link
                  href="/dashboard"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#C8F904] px-3.5 py-2 text-sm font-semibold text-[#111312] hover:bg-[#C8F904]/90 transition-colors"
                >
                  <UserIcon className="h-4 w-4" aria-hidden="true" />
                  <span>Dashboard</span>
                </Link>
              )}
              {user.role === "ADMIN" && (
                <Link
                  href="/admin/check-in"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#242826] border border-[#6B726E]/40 px-3.5 py-2 text-sm font-semibold text-[#F6F7F6] hover:bg-[#111312] transition-colors"
                >
                  <QrCode className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden sm:inline">Scanner QR</span>
                </Link>
              )}
              <Button
                variant="outline"
                onClick={handleLogout}
                aria-label="Keluar dari akun"
                className="min-h-[40px] px-3 border-[#6B726E]/40 bg-[#242826] text-[#F6F7F6] hover:bg-[#111312]"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span className="hidden md:inline">Keluar</span>
              </Button>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className="inline-flex items-center justify-center rounded-lg border border-[#6B726E]/40 bg-[#242826] px-4 py-2 text-sm font-semibold text-[#F6F7F6] hover:bg-[#111312] transition-colors"
              >
                Masuk
              </Link>
              <Link
                href="/register"
                className="inline-flex items-center justify-center rounded-lg bg-[#C8F904] px-4 py-2 text-sm font-semibold text-[#111312] hover:bg-[#C8F904]/90 transition-colors"
              >
                Daftar Member
              </Link>
            </>
          )}
        </nav>
      </div>

      {promoTitle && !promoClosed && (
        <div
          className={`relative bg-[#111312] px-4 sm:px-8 transition-all duration-300 ${
            compact
              ? "mx-auto mt-2 w-[calc(100%-8rem)] max-w-2xl rounded-full border-4 border-black py-1 shadow-lg [&_p]:text-[11px]"
              : "border-t border-white/15 py-2"
          }`}
        >
          <div className="mx-auto max-w-7xl flex items-center justify-center gap-2 text-center">
            <Sparkles
              className="h-3.5 w-3.5 shrink-0 text-[#C8F904]"
              aria-hidden="true"
            />
            <p className="text-xs font-semibold text-[#C8F904]">{promoTitle}</p>
          </div>
          <button
            type="button"
            aria-label="Tutup promo"
            onClick={() => setPromoClosed(true)}
            className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-7 w-7 items-center justify-center rounded-md text-[#F6F7F6]/70 hover:bg-white/10 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </header>
  );
}

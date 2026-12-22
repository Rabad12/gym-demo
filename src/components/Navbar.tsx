"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarCheck,
  Dumbbell,
  LogOut,
  Menu,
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

const NON_LANDING_LINKS = [
  { href: "/#paket", label: "Paket" },
  { href: "/#trainer", label: "Trainer" },
];

// Below the breakpoint the burger replaces the links and account buttons;
// from the breakpoint up the buttons are shown and the burger is hidden.
// Tailwind classes must stay whole strings so the build can find them.
const LAYOUT = {
  sm: { burger: "sm:hidden", actions: "hidden sm:flex" },
  md: { burger: "md:hidden", actions: "hidden md:flex" },
  lg: { burger: "lg:hidden", actions: "hidden lg:flex" },
} as const;

const MENU_ITEM =
  "block w-full rounded-lg px-3 py-3 text-left text-sm font-semibold text-[#F6F7F6]/90 hover:bg-white/10";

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
  const [menuOpen, setMenuOpen] = useState(false);
  // Same breakpoint as the links that the burger takes over: lg for members on the landing page, md for guests there.
  const layout = LAYOUT[!landingNav ? "sm" : user ? "lg" : "md"];
  const menuLinks = landingNav ? LANDING_LINKS : NON_LANDING_LINKS;
  const roleLink = user
    ? user.role === "ADMIN"
      ? { href: "/admin", label: "Panel Admin" }
      : user.role === "TRAINER"
        ? { href: "/trainer", label: "Booking Trainer" }
        : { href: "/dashboard", label: "Dashboard" }
    : null;

  useEffect(() => {
    // Two thresholds, so a small scroll (for example the iPhone keyboard moving the page) cannot
    // flip the header back and forth: it only goes compact past 120px and returns below 40px.
    const onScroll = () => {
      const y = window.scrollY;
      setCompact((was) => (was ? y > 40 : y > 120));
    };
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

  function closeMenu() {
    setMenuOpen(false);
  }

  return (
    <header
      className={`sticky top-0 z-40 text-[#F6F7F6] transition-all duration-300 ${
        compact ? "bg-transparent" : "bg-[#0D0F0E] border-b border-white/15"
      }`}
    >
      <div
        className={`relative mx-auto flex items-center justify-between gap-4 sm:gap-6 px-4 sm:px-8 transition-all duration-300 ${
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
              <div className={`${layout.actions} items-center gap-2 sm:gap-3`}>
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
                    <span>Booking Trainer</span>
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
              </div>
            </>
          ) : (
            <>
              <div className={`${layout.actions} items-center`}>
                <Link
                  href="/login"
                  className="inline-flex items-center justify-center rounded-lg border border-[#6B726E]/40 bg-[#242826] px-4 py-2 text-sm font-semibold text-[#F6F7F6] hover:bg-[#111312] transition-colors"
                >
                  Masuk
                </Link>
              </div>
              <Link
                href="/register"
                className="inline-flex items-center justify-center whitespace-nowrap rounded-lg bg-[#C8F904] px-4 py-2 text-sm font-semibold text-[#111312] hover:bg-[#C8F904]/90 transition-colors"
              >
                Daftar Member
              </Link>
            </>
          )}

          <button
            type="button"
            aria-label={menuOpen ? "Tutup menu" : "Buka menu"}
            aria-expanded={menuOpen}
            aria-controls="menu-mobile"
            onClick={() => setMenuOpen((open) => !open)}
            className={`${layout.burger} inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#6B726E]/40 bg-[#242826] text-[#F6F7F6] hover:bg-[#111312] transition-colors`}
          >
            {menuOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
          </button>
        </nav>

        <nav
          id="menu-mobile"
          aria-label="Menu mobile"
          className={`${menuOpen ? "" : "hidden"} ${layout.burger} absolute inset-x-0 top-full z-50 max-h-[70vh] overflow-y-auto border-t border-white/15 bg-[#0D0F0E] px-4 py-3 shadow-lg`}
        >
          {menuLinks.map((item) => (
            <Link key={item.href} href={item.href} onClick={closeMenu} className={MENU_ITEM}>
              {item.label}
            </Link>
          ))}
          {user ? (
            <>
              {roleLink && (
                <Link href={roleLink.href} onClick={closeMenu} className={MENU_ITEM}>
                  {roleLink.label}
                </Link>
              )}
              {user.role === "ADMIN" && (
                <Link href="/admin/check-in" onClick={closeMenu} className={MENU_ITEM}>
                  Scanner QR
                </Link>
              )}
              <button
                type="button"
                onClick={() => {
                  closeMenu();
                  void handleLogout();
                }}
                className={MENU_ITEM}
              >
                Keluar
              </button>
            </>
          ) : (
            <Link href="/login" onClick={closeMenu} className={MENU_ITEM}>
              Masuk
            </Link>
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

"use client";

import { useEffect, useRef, useState } from "react";
import { Bell } from "lucide-react";
import type { AdminNotification } from "@/lib/admin-notifications";
import { formatJakartaDateTime } from "@/lib/timezone";
import { cn } from "@/lib/utils";

export function AdminNotificationBell() {
  const [items, setItems] = useState<AdminNotification[]>([]);
  const [unseen, setUnseen] = useState(0);
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    async function load() {
      if (document.hidden) return;
      try {
        const res = await fetch("/api/admin/notifications", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { unseen: number; items: AdminNotification[] };
        setItems(data.items);
        setUnseen(data.unseen);
      } catch {
        // Network blip: the next tick retries.
      }
    }
    void load();
    const timer = setInterval(() => void load(), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    function onClick(e: MouseEvent) {
      if (!wrapperRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [open]);

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next && unseen > 0) {
      setUnseen(0);
      void fetch("/api/admin/notifications/seen", { method: "POST" }).catch(() => undefined);
    }
  }

  return (
    <div ref={wrapperRef} className="relative">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-label={`Notifikasi, ${unseen} belum dilihat`}
        className="relative inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100"
      >
        <Bell className="h-5 w-5" aria-hidden="true" />
        {unseen > 0 && (
          <span className="absolute right-0.5 top-0.5 min-w-[18px] rounded-full bg-rose-600 px-1 text-center text-[11px] font-bold leading-[18px] text-white">
            {unseen > 9 ? "9+" : unseen}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notifikasi admin"
          className="absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white p-2 shadow-lg"
        >
          {items.length === 0 ? (
            <p className="p-3 text-sm text-slate-500">Belum ada kejadian 7 hari terakhir.</p>
          ) : (
            <ul className="max-h-96 overflow-y-auto">
              {items.map((item) => (
                <li key={item.id} className="rounded-lg px-3 py-2 hover:bg-slate-50">
                  <p
                    className={cn(
                      "text-sm",
                      item.kind === "REFUND_NEEDED" ? "text-rose-800" : "text-slate-800",
                      item.unseen && "font-semibold"
                    )}
                  >
                    {item.text}
                  </p>
                  <p className="text-xs text-slate-500">{formatJakartaDateTime(item.at)}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

import Link from "next/link";

const TABS = [
  { key: "panel", href: "/admin", label: "Panel" },
  { key: "tunai", href: "/admin/tunai", label: "Konfirmasi Tunai" },
] as const;

export function AdminTabs({ active, cashCount }: { active: "panel" | "tunai"; cashCount: number }) {
  return (
    <nav aria-label="Menu admin" className="flex flex-wrap gap-1 border-b border-slate-200">
      {TABS.map((tab) => {
        const isActive = tab.key === active;
        const label = tab.key === "tunai" && cashCount > 0 ? `${tab.label} (${cashCount})` : tab.label;
        return (
          <Link
            key={tab.key}
            href={tab.href}
            aria-current={isActive ? "page" : undefined}
            className={`-mb-px border-b-2 px-4 py-2 text-sm font-semibold transition-colors ${
              isActive ? "border-[#111312] text-slate-900" : "border-transparent text-slate-500 hover:text-slate-900"
            }`}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

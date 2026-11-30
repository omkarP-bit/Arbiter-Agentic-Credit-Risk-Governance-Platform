"use client";

import { usePathname } from "next/navigation";
import { FileText, Box, Activity, Menu } from "lucide-react";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { ModeToggle } from "@/components/ui/ModeToggle";
import { useMobileNav } from "@/lib/mobile-nav-context";

const NAV_ITEMS = [
  { href: "/decisions", label: "Decisions", icon: FileText },
  { href: "/models", label: "Models", icon: Box },
  { href: "/drift", label: "Drift", icon: Activity },
] as const;

export function Header() {
  const pathname = usePathname();
  const { setOpen } = useMobileNav();
  const currentPage = NAV_ITEMS.find((item) => item.href === pathname);
  const PageIcon = currentPage?.icon ?? FileText;

  return (
    <header
      className="sticky top-0 z-40 flex items-center justify-between gap-3 px-4 sm:px-6 lg:px-8"
      style={{
        height: 80,
        background: "var(--header-bg)",
        borderBottom: "1px solid var(--border)",
        backdropFilter: "blur(14px)",
      }}
    >
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open navigation menu"
          className="lg:hidden flex items-center justify-center rounded-full"
          style={{ width: 44, height: 44, background: "var(--surface-2)", color: "var(--text-secondary)" }}
        >
          <Menu className="w-5 h-5" />
        </button>

        <div
          className="hidden sm:flex items-center justify-center flex-shrink-0"
          style={{
            width: 40,
            height: 40,
            borderRadius: 12,
            background: "var(--primary-soft)",
            color: "var(--primary)",
          }}
        >
          <PageIcon className="w-5 h-5" />
        </div>
        <h2 className="truncate" style={{ fontSize: 24, fontWeight: 700, color: "var(--text)" }}>
          {currentPage?.label ?? "Overview"}
        </h2>
      </div>

      <div className="flex items-center gap-2 sm:gap-3">
        <ModeToggle />
        <ThemeToggle />
      </div>
    </header>
  );
}

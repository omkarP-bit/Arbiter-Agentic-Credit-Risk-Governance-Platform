"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { Scale, FileText, Box, Activity, X } from "lucide-react";
import { useMobileNav } from "@/lib/mobile-nav-context";

const NAV_ITEMS = [
  { href: "/decisions", label: "Decisions", icon: FileText },
  { href: "/models", label: "Models", icon: Box },
  { href: "/drift", label: "Drift", icon: Activity },
] as const;

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();

  return (
    <nav className="flex flex-col gap-1 px-3 mt-6" aria-label="Primary">
      {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
        const active = pathname === href;
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className="relative flex items-center gap-4 transition-colors duration-150"
            style={{
              height: 48,
              padding: "0 24px",
              borderRadius: 12,
              background: active ? "var(--primary-soft)" : "transparent",
              color: active ? "var(--primary)" : "var(--text-muted)",
              fontWeight: active ? 600 : 500,
              fontSize: 14,
            }}
            onMouseEnter={(e) => {
              if (!active) e.currentTarget.style.background = "var(--surface-2)";
            }}
            onMouseLeave={(e) => {
              if (!active) e.currentTarget.style.background = "transparent";
            }}
          >
            {active && (
              <motion.span
                layoutId="sidebar-active-bar"
                className="absolute left-0 top-1/2 -translate-y-1/2"
                style={{
                  width: 4,
                  height: 28,
                  borderRadius: "0 6px 6px 0",
                  background: "var(--primary)",
                }}
              />
            )}
            <Icon className="w-5 h-5 flex-shrink-0" />
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

function Brand() {
  return (
    <Link href="/" className="flex items-center gap-3" aria-label="Arbiter home">
      <div
        className="flex items-center justify-center flex-shrink-0"
        style={{
          width: 40,
          height: 40,
          borderRadius: 12,
          background: "var(--gradient-blue)",
          color: "#fff",
          boxShadow: "0 8px 18px rgba(45, 96, 255, 0.28)",
        }}
      >
        <Scale className="w-5 h-5" />
      </div>
      <div className="min-w-0">
        <p style={{ fontSize: 20, fontWeight: 700, lineHeight: 1.1, color: "var(--text)" }}>Arbiter</p>
        <p style={{ fontSize: 11, fontWeight: 500, color: "var(--text-muted)" }}>Governance</p>
      </div>
    </Link>
  );
}

function PipelineStatus() {
  return (
    <div
      className="flex items-center gap-3"
      style={{
        borderRadius: 16,
        background: "var(--surface-2)",
        padding: "14px 16px",
      }}
    >
      <span className="relative flex" style={{ width: 10, height: 10 }}>
        <span
          className="absolute inline-flex h-full w-full rounded-full animate-ping"
          style={{ background: "var(--success)", opacity: 0.45 }}
        />
        <span className="relative inline-flex rounded-full" style={{ width: 10, height: 10, background: "var(--success)" }} />
      </span>
      <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)" }}>Pipeline active</span>
    </div>
  );
}

export function Sidebar() {
  const { open, setOpen } = useMobileNav();
  const panelRef = useRef<HTMLDivElement>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);

  // ESC closes; Tab is trapped inside the drawer while it is open.
  useEffect(() => {
    if (!open) return;

    restoreFocusRef.current = document.activeElement as HTMLElement | null;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        return;
      }
      if (event.key !== "Tab" || !panelRef.current) return;

      const focusable = panelRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    document.body.style.overflow = "hidden";
    panelRef.current?.querySelector<HTMLElement>("a[href], button")?.focus();

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = "";
      restoreFocusRef.current?.focus();
    };
  }, [open, setOpen]);

  return (
    <>
      {/* Desktop sidebar */}
      <aside
        className="hidden lg:flex flex-col flex-shrink-0 h-screen sticky top-0"
        style={{
          width: 248,
          background: "var(--surface)",
          borderRight: "1px solid var(--border)",
        }}
      >
        <div style={{ padding: "28px 24px 20px" }}>
          <Brand />
        </div>
        <NavList />
        <div className="mt-auto" style={{ padding: 20 }}>
          <PipelineStatus />
        </div>
      </aside>

      {/* Mobile drawer */}
      <AnimatePresence>
        {open && (
          <div className="lg:hidden fixed inset-0 z-50">
            <motion.button
              type="button"
              aria-label="Close navigation menu"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setOpen(false)}
              className="absolute inset-0"
              style={{ background: "rgba(15, 23, 42, 0.45)", backdropFilter: "blur(2px)" }}
            />
            <motion.div
              ref={panelRef}
              role="dialog"
              aria-modal="true"
              aria-label="Navigation"
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "spring", damping: 28, stiffness: 260 }}
              className="absolute left-0 top-0 bottom-0 flex flex-col"
              style={{
                width: 280,
                maxWidth: "85vw",
                background: "var(--surface)",
                borderRight: "1px solid var(--border)",
              }}
            >
              <div className="flex items-center justify-between" style={{ padding: "20px 20px 8px" }}>
                <Brand />
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close navigation menu"
                  className="flex items-center justify-center rounded-full"
                  style={{ width: 40, height: 40, background: "var(--surface-2)", color: "var(--text-secondary)" }}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <NavList onNavigate={() => setOpen(false)} />
              <div className="mt-auto" style={{ padding: 20 }}>
                <PipelineStatus />
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}

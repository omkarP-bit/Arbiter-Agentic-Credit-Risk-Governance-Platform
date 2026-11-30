"use client";

import { motion, AnimatePresence } from "framer-motion";
import { Check, Copy, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { AuditLogEntry } from "@/lib/types";

function JsonValue({ value }: { value: unknown }) {
  if (typeof value === "boolean") {
    return <span style={{ color: "var(--json-bool)" }}>{value ? "true" : "false"}</span>;
  }
  if (typeof value === "number") {
    return <span style={{ color: "var(--json-number)" }}>{value}</span>;
  }
  if (typeof value === "string") {
    return <span style={{ color: "var(--json-string)" }}>&quot;{value}&quot;</span>;
  }
  if (Array.isArray(value)) {
    return (
      <span>
        [{"\n"}
        {value.map((v, i) => (
          <span key={i} className="pl-4">
            {"  "}
            <JsonValue value={v} />
            {i < value.length - 1 ? "," : ""}
            {"\n"}
          </span>
        ))}
        ]
      </span>
    );
  }
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>);
    return (
      <span>
        {"{\n"}
        {entries.map(([k, v], i) => (
          <span key={k} className="pl-4">
            {"  "}
            <span style={{ color: "var(--json-key)" }}>&quot;{k}&quot;</span>:{" "}
            <JsonValue value={v} />
            {i < entries.length - 1 ? "," : ""}
            {"\n"}
          </span>
        ))}
        {"}"}
      </span>
    );
  }
  return <span>{String(value)}</span>;
}

export function EvidenceDrawer({
  entry,
  onClose,
}: {
  entry: AuditLogEntry | null;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Dialog behaviour: Escape closes, Tab stays inside, the page behind does
  // not scroll, and focus returns to the row that opened the drawer.
  useEffect(() => {
    if (!entry) return;
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    document.body.style.overflow = "hidden";

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onCloseRef.current();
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
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = "";
      previous?.focus();
    };
  }, [entry]);

  const handleCopy = () => {
    if (entry) {
      navigator.clipboard.writeText(JSON.stringify(entry.evidence, null, 2));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <AnimatePresence>
      {entry && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-50"
            style={{ background: "rgba(15, 23, 42, 0.4)", backdropFilter: "blur(4px)" }}
          />
          <motion.div
            ref={panelRef}
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", damping: 28, stiffness: 260 }}
            className="fixed bottom-0 right-0 top-0 z-50 w-full max-w-lg overflow-y-auto"
            style={{
              background: "var(--surface)",
              borderLeft: "1px solid var(--border)",
              borderTopLeftRadius: 24,
              borderBottomLeftRadius: 24,
            }}
            role="dialog"
            aria-modal="true"
            aria-label="Evidence bundle"
          >
            <div
              className="sticky top-0 z-10 flex items-center justify-between gap-3 px-5 py-4"
              style={{ background: "var(--surface)", borderBottom: "1px solid var(--border)" }}
            >
              <div className="min-w-0">
                <h3 className="truncate font-semibold" style={{ color: "var(--text)" }}>
                  Evidence Bundle
                </h3>
                <p className="mt-0.5 truncate text-xs" style={{ color: "var(--text-muted)" }}>
                  {entry.model_name} v{entry.model_version}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopy}
                  aria-label="Copy evidence JSON"
                  className="flex h-10 w-10 items-center justify-center rounded-full transition-colors"
                  style={{ background: "var(--surface-2)", color: "var(--text-secondary)" }}
                >
                  {copied ? <Check className="h-4 w-4" style={{ color: "var(--success)" }} /> : <Copy className="h-4 w-4" />}
                </button>
                <button
                  ref={closeRef}
                  type="button"
                  onClick={onClose}
                  aria-label="Close evidence bundle"
                  className="flex h-10 w-10 items-center justify-center rounded-full transition-colors"
                  style={{ background: "var(--surface-2)", color: "var(--text-secondary)" }}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="p-5">
              <pre
                className="overflow-x-auto whitespace-pre-wrap break-words rounded-2xl p-4 font-mono text-xs leading-relaxed"
                style={{ background: "var(--surface-2)", color: "var(--text)" }}
              >
                <JsonValue value={entry.evidence} />
              </pre>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, ChevronUp, ExternalLink } from "lucide-react";

import { DecisionBadge } from "./DecisionBadge";
import { EvidenceDrawer } from "./EvidenceDrawer";
import { EmptyState } from "@/components/shared/EmptyState";
import { SearchInput } from "@/components/ui/SearchInput";
import { PillButton } from "@/components/ui-v2/PillButton";
import { SegmentedTabs } from "@/components/ui-v2/SegmentedTabs";
import type { AuditLogEntry } from "@/lib/types";

const PAGE_SIZE = 10;

function dateLabel(value: string): string {
  return new Date(value).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function DecisionsTable({ data }: { data: AuditLogEntry[] }) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<string>("all");
  const [page, setPage] = useState(0);
  const [selectedEntry, setSelectedEntry] = useState<AuditLogEntry | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<"desc" | "asc">("desc");

  const counts = useMemo(
    () => ({
      all: data.length,
      promote: data.filter((r) => r.decision === "promote").length,
      reject: data.filter((r) => r.decision === "reject").length,
      human_review: data.filter((r) => r.decision === "human_review").length,
    }),
    [data]
  );

  const tabs = [
    { key: "all", label: "All", count: counts.all },
    { key: "promote", label: "Promoted", count: counts.promote },
    { key: "reject", label: "Rejected", count: counts.reject },
    { key: "human_review", label: "Review", count: counts.human_review },
  ] as const;

  const filtered = useMemo(() => {
    let result = data;
    if (filter !== "all") result = result.filter((r) => r.decision === filter);
    if (search) {
      const q = search.toLowerCase();
      result = result.filter(
        (r) =>
          r.model_name.toLowerCase().includes(q) ||
          r.rationale.toLowerCase().includes(q) ||
          String(r.model_version).includes(q)
      );
    }
    return [...result].sort((a, b) =>
      sortDir === "desc"
        ? new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        : new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    );
  }, [data, filter, search, sortDir]);

  const paged = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  const totalPages = Math.ceil(filtered.length / PAGE_SIZE);

  if (data.length === 0) {
    return (
      <EmptyState
        title="No governance decisions"
        description="Decisions appear here after the first model promotion cycle runs."
      />
    );
  }

  return (
    <>
      {/* ── Toolbar ──────────────────────────────────────────── */}
      <div className="space-y-3 px-4 pb-1 pt-4 sm:px-6">
        <SearchInput
          value={search}
          onChange={(value) => {
            setSearch(value);
            setPage(0);
          }}
          placeholder="Search by model, version, or rationale..."
        />

        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <SegmentedTabs
            tabs={tabs}
            value={filter}
            onChange={(key) => {
              setFilter(key);
              setPage(0);
            }}
            ariaLabel="Filter decisions"
          />
          <span className="pb-2 text-xs" style={{ color: "var(--text-muted)" }}>
            {filtered.length} result{filtered.length !== 1 ? "s" : ""}
          </span>
        </div>
      </div>

      {/* ── Desktop table ─────────────────────────────────────── */}
      {filtered.length === 0 ? (
        <EmptyState
          title="No matching decisions"
          description="Try a different search term or clear the active filter."
          action={
            <PillButton
              onClick={() => {
                setSearch("");
                setFilter("all");
                setPage(0);
              }}
            >
              Clear filters
            </PillButton>
          }
        />
      ) : (
        <>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full" style={{ borderCollapse: "separate", borderSpacing: 0 }}>
          <thead>
            <tr style={{ background: "var(--surface-2)" }}>
              {[
                { key: "time", label: "Time", sortable: true },
                { key: "model", label: "Model" },
                { key: "version", label: "Ver" },
                { key: "decision", label: "Decision" },
                { key: "rationale", label: "Rationale" },
                { key: "evidence", label: "", width: "64px" },
              ].map(({ key, label, sortable, width }) => (
                <th
                  key={key}
                  className="text-left text-[11px] font-semibold uppercase tracking-[0.08em]"
                  style={{
                    color: "var(--text-muted)",
                    padding: "12px 16px",
                    width: width || "auto",
                  }}
                >
                  {sortable ? (
                    <button
                      type="button"
                      onClick={() => setSortDir(sortDir === "desc" ? "asc" : "desc")}
                      className="flex items-center gap-1 transition-opacity hover:opacity-70"
                    >
                      {label}
                      {sortDir === "desc" ? <ChevronDown className="h-3 w-3" /> : <ChevronUp className="h-3 w-3" />}
                    </button>
                  ) : (
                    label
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <AnimatePresence initial={false}>
              {paged.map((entry) => {
                const expanded = expandedId === entry.id;
                return (
                  <motion.tr
                    key={entry.id}
                    layout
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="group cursor-pointer transition-colors"
                    style={{ borderBottom: "1px solid var(--border)" }}
                    onMouseEnter={(e) => { e.currentTarget.style.background = "var(--surface-2)"; }}
                    onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
                    onClick={() => setExpandedId(expanded ? null : entry.id)}
                    aria-expanded={expanded}
                  >
                    <td className="whitespace-nowrap text-sm" style={{ padding: "0 16px", height: 72, color: "var(--text-secondary)" }}>
                      {dateLabel(entry.created_at)}
                    </td>
                    <td style={{ padding: "0 16px" }}>
                      <span className="font-mono text-sm font-medium" style={{ color: "var(--text)" }}>
                        {entry.model_name}
                      </span>
                    </td>
                    <td style={{ padding: "0 16px" }}>
                      <span
                        className="inline-flex h-8 w-8 items-center justify-center rounded-[10px] text-xs font-bold"
                        style={{ background: "var(--primary-soft)", color: "var(--primary)" }}
                      >
                        {entry.model_version}
                      </span>
                    </td>
                    <td style={{ padding: "0 16px" }}>
                      <DecisionBadge decision={entry.decision} />
                    </td>
                    <td style={{ padding: "0 16px" }}>
                      <p
                        className="line-clamp-2 max-w-xl text-sm leading-relaxed"
                        title={entry.rationale}
                        style={{ color: "var(--text-muted)" }}
                      >
                        {entry.rationale}
                      </p>
                    </td>
                    <td style={{ padding: "0 16px" }}>
                      <button
                        type="button"
                        aria-label={`Open evidence bundle for ${entry.model_name} v${entry.model_version}`}
                        onClick={(event) => {
                          event.stopPropagation();
                          setSelectedEntry(entry);
                        }}
                        className="flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:bg-[var(--primary-soft)]"
                        style={{ color: "var(--text-muted)" }}
                      >
                        <ExternalLink className="h-4 w-4" />
                      </button>
                    </td>
                  </motion.tr>
                );
              })}
            </AnimatePresence>
          </tbody>
        </table>

        {expandedId && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            className="mx-4 mb-4 rounded-2xl p-4 sm:mx-6"
            style={{ background: "var(--surface-2)" }}
          >
            {(() => {
              const entry = paged.find((r) => r.id === expandedId);
              if (!entry) return null;
              return (
                <div className="space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.1em]" style={{ color: "var(--text-muted)" }}>
                    Full rationale — {entry.model_name} v{entry.model_version}
                  </p>
                  <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                    {entry.rationale}
                  </p>
                  <button
                    type="button"
                    onClick={() => setSelectedEntry(entry)}
                    className="text-[13px] font-semibold"
                    style={{ color: "var(--primary)" }}
                  >
                    Open evidence bundle →
                  </button>
                </div>
              );
            })()}
          </motion.div>
        )}
      </div>

      {/* ── Mobile stacked cards ──────────────────────────────── */}
      <div className="space-y-3 p-4 md:hidden">
        {paged.map((entry) => {
          const expanded = expandedId === entry.id;
          return (
            <div
              key={entry.id}
              className="rounded-2xl p-4"
              style={{ background: "var(--surface-2)" }}
              onClick={() => setExpandedId(expanded ? null : entry.id)}
            >
              <div className="flex items-center gap-2">
                <span
                  className="inline-flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-[10px] text-xs font-bold"
                  style={{ background: "var(--primary-soft)", color: "var(--primary)" }}
                >
                  {entry.model_version}
                </span>
                <span className="min-w-0 flex-1 truncate font-mono text-sm font-medium" style={{ color: "var(--text)" }}>
                  {entry.model_name}
                </span>
                <DecisionBadge decision={entry.decision} />
              </div>
              <p className="mt-2 text-xs" style={{ color: "var(--text-muted)" }}>
                {dateLabel(entry.created_at)}
              </p>
              <p
                className={`mt-2 text-sm leading-relaxed ${expanded ? "" : "line-clamp-3"}`}
                style={{ color: "var(--text-secondary)" }}
              >
                {entry.rationale}
              </p>
              <div className="mt-3 flex items-center justify-between">
                <span className="text-xs font-semibold" style={{ color: "var(--primary)" }}>
                  {expanded ? "Show less" : "Show more"}
                </span>
                <button
                  type="button"
                  aria-label={`Open evidence bundle for ${entry.model_name} v${entry.model_version}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    setSelectedEntry(entry);
                  }}
                  className="flex h-9 w-9 items-center justify-center rounded-full"
                  style={{ background: "var(--surface)", color: "var(--text-muted)" }}
                >
                  <ExternalLink className="h-4 w-4" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* ── Pagination ────────────────────────────────────────── */}
      {totalPages > 1 && (
        <div
          className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6"
          style={{ borderTop: "1px solid var(--border)" }}
        >
          <span className="text-sm" style={{ color: "var(--text-muted)" }}>
            Page {page + 1} of {totalPages}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPage(Math.max(0, page - 1))}
              disabled={page === 0}
              className="rounded-full px-3 py-2 text-sm font-medium transition-opacity disabled:cursor-not-allowed disabled:opacity-30"
              style={{ background: "var(--surface-2)", color: "var(--text-secondary)" }}
            >
              Previous
            </button>
            {Array.from({ length: totalPages }).map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setPage(i)}
                aria-current={page === i ? "page" : undefined}
                className="h-9 w-9 rounded-[10px] text-sm font-semibold transition-colors"
                style={{
                  background: page === i ? "var(--primary)" : "transparent",
                  color: page === i ? "#fff" : "var(--text-muted)",
                }}
              >
                {i + 1}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setPage(Math.min(totalPages - 1, page + 1))}
              disabled={page >= totalPages - 1}
              className="rounded-full px-3 py-2 text-sm font-medium transition-opacity disabled:cursor-not-allowed disabled:opacity-30"
              style={{ background: "var(--surface-2)", color: "var(--text-secondary)" }}
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* ── Evidence Drawer ───────────────────────────────────── */}
        </>
      )}

      <EvidenceDrawer entry={selectedEntry} onClose={() => setSelectedEntry(null)} />
    </>
  );
}

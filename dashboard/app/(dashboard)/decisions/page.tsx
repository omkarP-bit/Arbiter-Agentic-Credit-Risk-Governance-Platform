"use client";

import { motion } from "framer-motion";
import { AlertTriangle, CheckCircle, FileText, RefreshCw, XCircle } from "lucide-react";

import { DecisionsTable } from "@/components/decisions/DecisionsTable";
import { ErrorState } from "@/components/shared/ErrorState";
import { LoadingSkeleton } from "@/components/shared/LoadingSkeleton";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card, SectionTitle } from "@/components/ui-v2/Card";
import { KpiCard } from "@/components/ui-v2/KpiCard";
import { useMode } from "@/lib/mode-context";
import type { AuditLogEntry } from "@/lib/types";
import { useApiData } from "@/lib/use-api";

interface DecisionsResponse {
  decisions: AuditLogEntry[];
  error?: string;
}

export default function DecisionsPage() {
  const { mode } = useMode();
  const { data, error, loading, reload } = useApiData<DecisionsResponse>("/api/decisions");
  const decisions = data?.decisions ?? [];

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.3 }}
      className="mx-auto max-w-[1440px] space-y-6 px-4 py-5 sm:px-5 lg:px-8 lg:py-8"
    >
      <PageHeader
        overline="Governance"
        title="Governance Decisions"
        subtitle={
          mode === "telemetry"
            ? "Real-time audit trail of every model promotion, rejection, and review decision."
            : `${decisions.length} decision${decisions.length === 1 ? "" : "s"} recorded. Filter by status or search by model name.`
        }
        action={
          <button
            type="button"
            onClick={() => void reload()}
            className="inline-flex items-center gap-2 self-start rounded-full px-4 py-2.5 text-sm font-semibold transition-opacity hover:opacity-80 sm:self-auto"
            style={{ background: "var(--surface)", color: "var(--text-secondary)", border: "1px solid var(--border)" }}
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        }
      />

      {error && decisions.length > 0 && (
        <div
          className="rounded-2xl px-4 py-3 text-sm"
          style={{ background: "var(--warning-soft)", color: "var(--warning)" }}
        >
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Total Decisions" value={decisions.length} icon={FileText} tone="primary" index={0} />
        <KpiCard
          label="Promoted"
          value={decisions.filter((r) => r.decision === "promote").length}
          icon={CheckCircle}
          tone="success"
          index={1}
        />
        <KpiCard
          label="Rejected"
          value={decisions.filter((r) => r.decision === "reject").length}
          icon={XCircle}
          tone="danger"
          index={2}
        />
        <KpiCard
          label="Under Review"
          value={decisions.filter((r) => r.decision === "human_review").length}
          icon={AlertTriangle}
          tone="warning"
          index={3}
        />
      </div>

      <div>
        <SectionTitle>Audit Trail</SectionTitle>
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
        >
          <Card>
            {loading && !data ? (
              <LoadingSkeleton rows={8} />
            ) : !data && error ? (
              <ErrorState
                title="Could not load decisions"
                description={error}
                onRetry={() => void reload()}
              />
            ) : (
              <DecisionsTable data={decisions} />
            )}
          </Card>
        </motion.div>
      </div>
    </motion.div>
  );
}

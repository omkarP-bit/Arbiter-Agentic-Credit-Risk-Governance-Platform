"use client";

import dynamic from "next/dynamic";
import { motion } from "framer-motion";
import { Activity, AlertTriangle, RefreshCw, Shield, TrendingUp } from "lucide-react";

import { ErrorState } from "@/components/shared/ErrorState";
import { LoadingSkeleton } from "@/components/shared/LoadingSkeleton";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card, SectionTitle } from "@/components/ui-v2/Card";
import { KpiCard } from "@/components/ui-v2/KpiCard";
import { useMode } from "@/lib/mode-context";
import type { DriftSnapshot } from "@/lib/types";
import { useApiData } from "@/lib/use-api";

const DriftChart = dynamic(() => import("@/components/drift/DriftChart").then((m) => m.DriftChart), { ssr: false, loading: () => <LoadingSkeleton rows={8} /> });
const FairnessChart = dynamic(() => import("@/components/drift/FairnessChart").then((m) => m.FairnessChart), { ssr: false, loading: () => <LoadingSkeleton rows={8} /> });

interface DriftResponse {
  snapshots: DriftSnapshot[];
  error?: string;
}

export default function DriftPage() {
  const { mode } = useMode();
  const { data, error, loading, reload } = useApiData<DriftResponse>("/api/drift");
  const snapshots = data?.snapshots ?? [];
  const latest = snapshots.length > 0 ? snapshots[snapshots.length - 1] : null;

  const cards = latest
    ? [
        {
          label: "Drifted Features",
          value: String(latest.num_drifted),
          icon: TrendingUp,
          ok: latest.num_drifted === 0,
        },
        {
          label: "Demographic Parity",
          value: latest.demographic_parity_diff.toFixed(4),
          icon: Shield,
          ok: latest.demographic_parity_diff <= 0.1,
        },
        {
          label: "Equalized Odds",
          value: latest.equalized_odds_diff.toFixed(4),
          icon: Shield,
          ok: latest.equalized_odds_diff <= 0.1,
        },
        {
          label: "ROC-AUC",
          value: latest.roc_auc.toFixed(3),
          icon: Activity,
          ok: latest.roc_auc >= 0.75,
        },
      ]
    : [];

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.3 }}
      className="mx-auto max-w-[1440px] space-y-6 px-4 py-5 sm:px-5 lg:px-8 lg:py-8"
    >
      <PageHeader
        overline="Monitoring"
        title="Drift & Fairness"
        subtitle={
          mode === "telemetry"
            ? "Real drift detection and fairness tracking, evaluated on the champion's held-out data."
            : latest
              ? `Latest check: ${new Date(latest.created_at).toLocaleDateString()}. Dataset drift: ${
                  latest.dataset_drift ? "Detected" : "None"
                }.`
              : "No drift checks recorded yet."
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

      {error && snapshots.length > 0 && (
        <div
          className="rounded-2xl px-4 py-3 text-sm"
          style={{ background: "var(--warning-soft)", color: "var(--warning)" }}
        >
          {error}
        </div>
      )}

      {loading && !data ? (
        <Card>
          <LoadingSkeleton rows={8} />
        </Card>
      ) : !data && error ? (
        <Card>
          <ErrorState
            title="Could not load drift data"
            description={error}
            onRetry={() => void reload()}
          />
        </Card>
      ) : (
        <>
          {latest && (
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-4">
              {cards.map(({ label, value, icon: Icon, ok }, i) => (
                <KpiCard
                  key={label}
                  label={label}
                  value={value}
                  icon={ok ? Icon : AlertTriangle}
                  tone={ok ? "success" : "danger"}
                  valueColor={ok ? undefined : "var(--danger)"}
                  index={i}
                  hint={ok ? "Within policy threshold" : "Outside policy threshold"}
                />
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <div>
              <SectionTitle
                action={
                  <span
                    className="flex h-9 w-9 items-center justify-center rounded-full"
                    style={{ background: "var(--primary-soft)", color: "var(--primary)" }}
                  >
                    <TrendingUp className="h-4 w-4" />
                  </span>
                }
              >
                Drifted Features Over Time
              </SectionTitle>
              <Card className="p-4">
                <DriftChart snapshots={snapshots} />
              </Card>
            </div>

            <div>
              <SectionTitle
                action={
                  <span
                    className="flex h-9 w-9 items-center justify-center rounded-full"
                    style={{ background: "var(--amber-soft)", color: "var(--warning)" }}
                  >
                    <Shield className="h-4 w-4" />
                  </span>
                }
              >
                Fairness Metrics Over Time
              </SectionTitle>
              <Card className="p-4">
                <FairnessChart snapshots={snapshots} />
              </Card>
            </div>
          </div>
        </>
      )}
    </motion.div>
  );
}

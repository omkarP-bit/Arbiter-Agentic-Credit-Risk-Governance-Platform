"use client";

import { motion } from "framer-motion";
import { Activity, ExternalLink } from "lucide-react";

import { PillButton } from "@/components/ui-v2/PillButton";
import { StatusPill, type StatusKind } from "@/components/ui-v2/StatusPill";
import type { ModelVersion } from "@/lib/types";

const STAGE_KIND: Record<string, StatusKind> = {
  Production: "production",
  Staging: "staging",
  Archived: "archived",
  None: "neutral",
};

const MLFLOW_UI = process.env.NEXT_PUBLIC_MLFLOW_UI_URL || "http://localhost:5000";

export function ModelCard({ model, index }: { model: ModelVersion; index: number }) {
  const isProduction = model.stage === "Production";

  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.05, duration: 0.25 }}
      whileHover={{ y: -2 }}
      className="card-v2 card-hover group p-5"
      style={isProduction ? { boxShadow: "0 0 0 2px var(--primary)" } : undefined}
    >
      {/* Header */}
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div
            className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl"
            style={{
              background: isProduction ? "var(--primary-soft)" : "var(--surface-2)",
              color: isProduction ? "var(--primary)" : "var(--text-muted)",
            }}
          >
            <Activity className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h3 className="truncate text-sm font-semibold" style={{ color: "var(--text)" }}>
              {model.name}
            </h3>
            <p className="mt-0.5 truncate font-mono text-[11px]" style={{ color: "var(--text-muted)" }}>
              v{model.version} · {model.run_id}
            </p>
          </div>
        </div>
        <StatusPill kind={STAGE_KIND[model.stage] ?? "neutral"} label={model.stage} />
      </div>

      {/* Metrics */}
      <div className="mb-4 grid grid-cols-3 gap-2">
        {[
          { label: "AUC", value: model.metrics.roc_auc },
          { label: "Gini", value: model.metrics.gini },
          { label: "ECE", value: model.metrics.ece },
        ].map(({ label, value }) => {
          const good = label === "AUC" ? value >= 0.8 : label === "Gini" ? value >= 0.6 : value <= 0.04;
          return (
            <div
              key={label}
              className="rounded-2xl px-2 py-3 text-center"
              style={{ background: "var(--surface-2)" }}
            >
              <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.08em]" style={{ color: "var(--text-muted)" }}>
                {label}
              </p>
              <p
                className="tabular text-lg font-bold leading-none"
                style={{ color: value > 0 ? (good ? "var(--success)" : "var(--danger)") : "var(--text-muted)" }}
              >
                {value > 0 ? value.toFixed(3) : "—"}
              </p>
            </div>
          );
        })}
      </div>

      {/* Footer */}
      <div
        className="flex items-center justify-between gap-3 pt-3"
        style={{ borderTop: "1px solid var(--border)" }}
      >
        <p className="text-xs" style={{ color: "var(--text-muted)" }}>
          {model.created_at}
        </p>
        <PillButton href={MLFLOW_UI}>
          View in MLflow <ExternalLink className="h-3 w-3" />
        </PillButton>
      </div>
    </motion.div>
  );
}

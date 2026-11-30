"use client";

import { motion } from "framer-motion";
import { Activity, Boxes, Cpu, RefreshCw } from "lucide-react";

import { ModelGrid } from "@/components/models/ModelGrid";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorState } from "@/components/shared/ErrorState";
import { LoadingSkeleton } from "@/components/shared/LoadingSkeleton";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card, SectionTitle } from "@/components/ui-v2/Card";
import { useMode } from "@/lib/mode-context";
import type { ModelVersion } from "@/lib/types";
import { useApiData } from "@/lib/use-api";

interface ModelsResponse {
  models: ModelVersion[];
  error?: string;
}

function metric(value: number): string {
  return value > 0 ? value.toFixed(3) : "—";
}

export default function ModelsPage() {
  const { mode } = useMode();
  const { data, error, loading, reload } = useApiData<ModelsResponse>("/api/models");
  const models = data?.models ?? [];
  const production = models.find((m) => m.stage === "Production");

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.3 }}
      className="mx-auto max-w-[1440px] space-y-6 px-4 py-5 sm:px-5 lg:px-8 lg:py-8"
    >
      <PageHeader
        overline="Registry"
        title="Model Registry"
        subtitle={
          mode === "telemetry"
            ? "Live view of every MLflow-registered model, its stage, and its held-out metrics."
            : `${models.length} model version${models.length === 1 ? "" : "s"}. Current champion: ${
                production ? `${production.name} v${production.version}` : "none"
              }.`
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

      {error && models.length > 0 && (
        <div
          className="rounded-2xl px-4 py-3 text-sm"
          style={{ background: "var(--warning-soft)", color: "var(--warning)" }}
        >
          {error}
        </div>
      )}

      {loading && !data ? (
        <Card>
          <LoadingSkeleton rows={6} />
        </Card>
      ) : !data && error ? (
        <Card>
          <ErrorState
            title="Could not load the registry"
            description={error}
            onRetry={() => void reload()}
          />
        </Card>
      ) : (
        <>
          {production ? (
            <motion.section
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.08 }}
              className="hero-gradient-blue relative overflow-hidden rounded-[24px] text-white"
              style={{ boxShadow: "0 18px 40px rgba(45, 96, 255, 0.24)" }}
            >
              <div
                className="pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full"
                style={{ background: "rgba(255, 255, 255, 0.14)" }}
              />
              <div
                className="pointer-events-none absolute -bottom-24 right-24 h-48 w-48 rounded-full"
                style={{ background: "rgba(255, 255, 255, 0.08)" }}
              />

              <div className="relative flex items-start justify-between gap-4 p-6 sm:p-8">
                <div className="flex min-w-0 items-center gap-4">
                  <div
                    className="flex h-14 w-14 flex-shrink-0 items-center justify-center rounded-2xl"
                    style={{ background: "rgba(255, 255, 255, 0.18)" }}
                  >
                    <Activity className="h-7 w-7" />
                  </div>
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-white/75">
                      <span className="h-1.5 w-1.5 rounded-full bg-white" />
                      Currently in production
                    </p>
                    <h2 className="mt-1.5 truncate text-xl font-bold sm:text-2xl">
                      {production.name}
                      <span className="ml-2 rounded-full bg-white/20 px-2.5 py-0.5 align-middle text-xs font-semibold">
                        v{production.version}
                      </span>
                    </h2>
                    <p className="mt-1 truncate text-sm capitalize text-white/75">{production.description}</p>
                  </div>
                </div>
                <Cpu className="hidden h-8 w-8 flex-shrink-0 text-white/50 sm:block" />
              </div>

              <div className="hero-strip relative grid grid-cols-3 divide-x divide-white/15">
                {[
                  { label: "ROC-AUC", value: metric(production.metrics.roc_auc) },
                  { label: "Gini", value: metric(production.metrics.gini) },
                  { label: "ECE", value: metric(production.metrics.ece) },
                ].map(({ label, value }) => (
                  <div key={label} className="px-4 py-4 text-center sm:px-6">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-white/70">
                      {label}
                    </p>
                    <p className="tabular mt-1 text-xl font-bold sm:text-2xl">{value}</p>
                  </div>
                ))}
              </div>
            </motion.section>
          ) : (
            <Card>
              <EmptyState
                title="No production model"
                description="Promote a registered model in MLflow to make it the champion."
                icon={Boxes}
              />
            </Card>
          )}

          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.16 }}
          >
            <SectionTitle>Model Versions</SectionTitle>
            <ModelGrid models={models} />
          </motion.div>
        </>
      )}
    </motion.div>
  );
}

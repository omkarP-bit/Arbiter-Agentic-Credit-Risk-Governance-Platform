// Server-side data access for the dashboard API routes.
// Real sources only: MLflow REST, the governance audit log, drift history.

import { readFile } from "node:fs/promises";
import path from "node:path";

import type { AuditLogEntry, DriftSnapshot, ModelVersion } from "@/lib/types";

export const MLFLOW_URI = process.env.MLFLOW_TRACKING_URI || "http://localhost:5000";
export const PROMETHEUS_URI = process.env.PROMETHEUS_URL || "http://localhost:9090";

const FETCH_TIMEOUT_MS = 5000;

function dataDir(): string {
  if (process.env.ARBITER_DATA_DIR) return process.env.ARBITER_DATA_DIR;
  const cwd = process.cwd();
  return cwd.endsWith("dashboard") ? path.resolve(cwd, "..", "data") : path.resolve(cwd, "data");
}

async function readJsonl<T>(relativePath: string): Promise<T[]> {
  const file = path.join(dataDir(), relativePath);
  try {
    const raw = await readFile(file, "utf-8");
    return raw
      .split(/\r?\n/)
      .filter((line) => line.trim().length > 0)
      .map((line) => JSON.parse(line) as T);
  } catch {
    return [];
  }
}

async function getJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

// ── MLflow ───────────────────────────────────────────────────────────────────

interface MlflowRegisteredModel {
  name: string;
  latest_versions?: Array<{ version: string; current_stage?: string }>;
}

interface MlflowModelVersion {
  name: string;
  version: string;
  current_stage?: string;
  run_id: string;
  creation_timestamp: number;
  description?: string;
}

interface MlflowRun {
  data?: {
    metrics?: Array<{ key: string; value: number }>;
    tags?: Array<{ key: string; value: string }>;
  };
}

function metricValue(run: MlflowRun | null, key: string): number {
  const metric = run?.data?.metrics?.find((m) => m.key === key);
  return typeof metric?.value === "number" ? metric.value : 0;
}

function tagValue(run: MlflowRun | null, key: string): string | undefined {
  return run?.data?.tags?.find((t) => t.key === key)?.value;
}

function formatDescription(run: MlflowRun | null): string {
  const family = tagValue(run, "model_family");
  if (family) return family.replace(/_/g, " ");
  return "Registered MLflow model";
}

export async function fetchModels(): Promise<{ models: ModelVersion[]; error?: string }> {
  const search = await getJson<{ registered_models?: MlflowRegisteredModel[] }>(
    `${MLFLOW_URI}/api/2.0/mlflow/registered-models/search?max_results=100`
  );
  if (!search) {
    return { models: [], error: `MLflow registry unreachable at ${MLFLOW_URI}` };
  }

  const models: ModelVersion[] = [];
  for (const registered of search.registered_models ?? []) {
    const filter = encodeURIComponent(`name='${registered.name}'`);
    const versions = await getJson<{ model_versions?: MlflowModelVersion[] }>(
      `${MLFLOW_URI}/api/2.0/mlflow/model-versions/search?filter=${filter}&max_results=200`
    );

    for (const version of versions?.model_versions ?? []) {
      const run = await getJson<{ run?: MlflowRun }>(
        `${MLFLOW_URI}/api/2.0/mlflow/runs/get?run_id=${version.run_id}`
      );
      models.push({
        name: version.name,
        version: Number(version.version),
        stage: (version.current_stage as ModelVersion["stage"]) || "None",
        run_id: version.run_id,
        metrics: {
          roc_auc: metricValue(run?.run ?? null, "roc_auc"),
          gini: metricValue(run?.run ?? null, "gini"),
          ece: metricValue(run?.run ?? null, "ece"),
        },
        created_at: new Date(version.creation_timestamp).toISOString().slice(0, 10),
        description: formatDescription(run?.run ?? null),
      });
    }
  }

  models.sort((a, b) => b.version - a.version);
  return { models };
}

// ── Decisions (audit log) ────────────────────────────────────────────────────

interface RawAuditRow {
  id?: string;
  decision: string;
  rationale: string;
  evidence?: Record<string, unknown>;
  created_at: string;
  model_name?: string;
  model_version?: number;
}

function normaliseDecision(value: string): AuditLogEntry["decision"] {
  if (value === "promote" || value === "reject") return value;
  return "human_review";
}

function toAuditEntry(row: RawAuditRow, index: number): AuditLogEntry {
  const evidence = (row.evidence ?? {}) as AuditLogEntry["evidence"];
  const model = (evidence.model ?? {}) as { name?: string; version?: string | number };
  const rawVersion = row.model_version ?? model.version;
  const version = typeof rawVersion === "number" ? rawVersion : Number.parseInt(String(rawVersion ?? ""), 10);

  return {
    id: row.id ?? `audit-${index}`,
    model_name: row.model_name ?? model.name ?? "credit_champion",
    model_version: Number.isFinite(version) ? version : 1,
    decision: normaliseDecision(row.decision),
    rationale: row.rationale,
    evidence,
    created_at: row.created_at,
  };
}

async function fetchSupabaseDecisions(): Promise<RawAuditRow[]> {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || url.includes("placeholder") || url.includes("your-project")) return [];

  try {
    const { createClient } = await import("@supabase/supabase-js");
    const client = createClient(url, key);
    const { data, error } = await client
      .from("audit_log")
      .select("id,evidence,decision,rationale,created_at")
      .order("created_at", { ascending: false })
      .limit(200);
    if (error || !data) return [];
    return data as RawAuditRow[];
  } catch {
    return [];
  }
}

export async function fetchDecisions(): Promise<{ decisions: AuditLogEntry[]; error?: string }> {
  const local = await readJsonl<RawAuditRow>("audit/audit_log.jsonl");
  if (local.length > 0) {
    const decisions = local
      .map(toAuditEntry)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    return { decisions };
  }

  const remote = await fetchSupabaseDecisions();
  if (remote.length > 0) {
    const decisions = remote
      .map(toAuditEntry)
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    return { decisions };
  }

  return {
    decisions: [],
    error: "No audit records yet — run scripts/run_pipeline.py to record a governance decision.",
  };
}

// ── Drift (history + Prometheus fallback) ────────────────────────────────────

interface RawDriftRow {
  id?: string;
  model_name?: string;
  created_at: string;
  drifted_features?: string[];
  dataset_drift?: boolean;
  demographic_parity_diff?: number;
  equalized_odds_diff?: number;
  roc_auc?: number;
  num_drifted?: number;
}

function toDriftSnapshot(row: RawDriftRow, index: number): DriftSnapshot {
  return {
    id: row.id ?? `drift-${index}`,
    model_name: row.model_name ?? "credit_champion",
    created_at: row.created_at,
    drifted_features: row.drifted_features ?? [],
    dataset_drift: row.dataset_drift ?? false,
    demographic_parity_diff: row.demographic_parity_diff ?? 0,
    equalized_odds_diff: row.equalized_odds_diff ?? 0,
    roc_auc: row.roc_auc ?? 0,
    num_drifted: row.num_drifted ?? (row.drifted_features?.length ?? 0),
  };
}

interface PromSample {
  metric?: Record<string, string>;
  value?: [number, string];
}

async function prometheusScalar(query: string): Promise<number | null> {
  const payload = await getJson<{ data?: { result?: PromSample[] } }>(
    `${PROMETHEUS_URI}/api/v1/query?query=${encodeURIComponent(query)}`
  );
  const value = payload?.data?.result?.[0]?.value?.[1];
  const parsed = value === undefined ? NaN : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

async function prometheusDriftedFeatures(): Promise<string[]> {
  const payload = await getJson<{ data?: { result?: PromSample[] } }>(
    `${PROMETHEUS_URI}/api/v1/query?query=${encodeURIComponent("feature_drift")}`
  );
  return (payload?.data?.result ?? [])
    .filter((sample) => Number(sample.value?.[1] ?? 0) === 1)
    .map((sample) => sample.metric?.feature ?? "unknown");
}

async function fetchPrometheusDrift(): Promise<DriftSnapshot[]> {
  const [driftScore, dpd, driftedFeatures] = await Promise.all([
    prometheusScalar("max(drift_score)"),
    prometheusScalar("max(fairness_dpd)"),
    prometheusDriftedFeatures(),
  ]);
  if (driftScore === null && dpd === null) return [];

  const models = await fetchModels();
  const production = models.models.find((m) => m.stage === "Production");

  return [
    {
      id: "prometheus-latest",
      model_name: production?.name ?? "credit_champion",
      created_at: new Date().toISOString(),
      drifted_features: driftedFeatures,
      dataset_drift: driftedFeatures.length > 0,
      demographic_parity_diff: dpd ?? 0,
      equalized_odds_diff: 0,
      roc_auc: production?.metrics.roc_auc ?? 0,
      num_drifted: driftedFeatures.length,
    },
  ];
}

export async function fetchDrift(): Promise<{ snapshots: DriftSnapshot[]; error?: string }> {
  const local = await readJsonl<RawDriftRow>("drift/drift_history.jsonl");
  if (local.length > 0) {
    const snapshots = local
      .map(toDriftSnapshot)
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
    return { snapshots };
  }

  const live = await fetchPrometheusDrift();
  if (live.length > 0) return { snapshots: live };

  return {
    snapshots: [],
    error: "No drift observations yet — run scripts/run_pipeline.py to evaluate the champion.",
  };
}

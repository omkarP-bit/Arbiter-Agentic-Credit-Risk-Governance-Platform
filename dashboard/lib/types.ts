// Shared dashboard data shapes.
// These mirror the governance pipeline's real outputs (MLflow registry,
// audit log, drift history) — no mock values live here.

export interface AuditLogEntry {
  id: string;
  model_name: string;
  model_version: number;
  decision: "promote" | "reject" | "human_review";
  rationale: string;
  evidence: {
    validation?: {
      performance?: { roc_auc: number; gini: number };
      fairness?: { demographic_parity_difference: number; equalized_odds_difference: number };
      calibration?: number;
      passed_hard_constraints?: boolean;
    };
    drift?: {
      drifted_features: string[];
      dataset_drift: boolean;
    };
    policy_verdict?: string;
    model?: { name?: string; version?: string | number; evaluated_rows?: number };
    [key: string]: unknown;
  };
  created_at: string;
}

export interface ModelVersion {
  name: string;
  version: number;
  stage: "Production" | "Staging" | "Archived" | "None";
  run_id: string;
  metrics: { roc_auc: number; gini: number; ece: number };
  created_at: string;
  description: string;
}

export interface DriftSnapshot {
  id: string;
  model_name: string;
  created_at: string;
  drifted_features: string[];
  dataset_drift: boolean;
  demographic_parity_diff: number;
  equalized_odds_diff: number;
  roc_auc: number;
  num_drifted: number;
}

export interface ApiError {
  error: string;
}

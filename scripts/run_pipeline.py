"""Run the real end-to-end governance cycle against the trained champion.

Unlike ``bootstrap_local.py`` (train + register only), this script evaluates the
*actual* production model on the held-out test split, computes real drift /
fairness / calibration metrics, evaluates the governance policy, records the
decision in the audit log, and writes the drift history the dashboard reads.

Every number it produces comes from real code paths — no placeholders.

Usage (repo root, MLflow on :5000, API on :8000 for /metrics):

    $env:PUSHGATEWAY_URL = "http://localhost:9091"   # optional: Prometheus
    python scripts/run_pipeline.py

Outputs:
    data/audit/audit_log.jsonl        (real decision records)
    data/drift/drift_history.jsonl    (real drift/fairness snapshots)
    MLflow run tags + Prometheus gauges
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd

REPO_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO_ROOT))

# Make .env values (GROQ_API_KEY, Supabase creds) available to libraries that
# read os.environ directly, such as ChatGroq.
from dotenv import load_dotenv  # noqa: E402

load_dotenv(REPO_ROOT / ".env")

from src.data.synthetic import (  # noqa: E402
    PROTECTED_COLUMN,
    TARGET_COLUMN,
    generate_dataset,
)
from src.features.feature_repo import FEATURE_NAMES  # noqa: E402

MODEL_NAME = "credit_champion"
DEFAULT_CUTOFF = datetime(2024, 6, 1)
RAW_DATA_PATH = Path("data/raw/loans.parquet")
DRIFT_HISTORY_PATH = Path("data/drift/drift_history.jsonl")
POLICY_PATH = "src/governance/rules/credit_policy.yaml"

_DECISION_MAP = {"pass": "promote", "fail": "reject", "review": "human_review"}


def _ensure_dataset(applicants: int, seed: int) -> pd.DataFrame:
    if RAW_DATA_PATH.exists():
        return pd.read_parquet(RAW_DATA_PATH)
    print(f"-> no dataset at {RAW_DATA_PATH}; generating {applicants} rows")
    frame = generate_dataset(applicants, seed=seed)
    RAW_DATA_PATH.parent.mkdir(parents=True, exist_ok=True)
    frame.to_parquet(RAW_DATA_PATH, index=False)
    return frame


def _load_production_model(tracking_uri: str):
    import mlflow
    import mlflow.sklearn

    mlflow.set_tracking_uri(tracking_uri)
    return mlflow.sklearn.load_model(f"models:/{MODEL_NAME}/Production")


def _append_drift_history(record: dict[str, object]) -> None:
    DRIFT_HISTORY_PATH.parent.mkdir(parents=True, exist_ok=True)
    with DRIFT_HISTORY_PATH.open("a", encoding="utf-8") as handle:
        handle.write(json.dumps(record, default=str) + "\n")


def _fallback_rationale(
    verdict: str, auc: float, dpd: float, ece: float, drifted: list[str]
) -> str:
    drifted_text = ", ".join(drifted) if drifted else "none"
    return (
        f"Policy verdict '{verdict}' for {MODEL_NAME}. "
        f"Held-out ROC-AUC={auc:.4f}, demographic parity difference={dpd:.4f}, "
        f"ECE={ece:.4f}, drifted features: {drifted_text}. "
        f"Decision derived deterministically from the governance policy "
        f"(LLM rationale unavailable)."
    )


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--applicants", type=int, default=3000)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--cutoff", default=DEFAULT_CUTOFF.date().isoformat())
    parser.add_argument(
        "--skip-agent", action="store_true", help="Use the deterministic decision only"
    )
    args = parser.parse_args()

    tracking_uri = os.environ.get("MLFLOW_TRACKING_URI", "http://localhost:5000")
    cutoff = datetime.fromisoformat(args.cutoff)

    from src.drift.detector import detect_drift
    from src.governance.evidence import compile_evidence
    from src.governance.policy_engine import evaluate_policy, load_policy
    from src.training.dataset_builder import build_splits
    from src.validation.calibration import expected_calibration_error
    from src.validation.fairness import compute_fairness
    from src.validation.performance import compute_performance
    from src.validation.report import build_validation_report

    df = _ensure_dataset(args.applicants, args.seed)
    train, test = build_splits(df, target=TARGET_COLUMN, cutoff_date=cutoff)
    if test.empty:
        print("ERROR: test split is empty — choose an earlier --cutoff")
        return 2

    print(f"-> loading production model {MODEL_NAME} from MLflow")
    model = _load_production_model(tracking_uri)

    # The concrete registry version (not just the stage label) so audit records
    # and the dashboard can show which version was evaluated.
    production_version: int | None = None
    try:
        from mlflow.tracking import MlflowClient

        latest = MlflowClient().get_latest_versions(MODEL_NAME, stages=["Production"])
        if latest:
            production_version = int(latest[0].version)
    except Exception as exc:
        print(f"  could not resolve production version: {exc}")

    X_test = test[FEATURE_NAMES].to_numpy(dtype=float)
    y_true = test[TARGET_COLUMN].to_numpy()
    y_scores = model.predict_proba(X_test)[:, 1]
    y_pred = (y_scores >= 0.5).astype(int)
    sensitive = test[PROTECTED_COLUMN].to_numpy()

    print("-> computing real validation metrics on the held-out split")
    perf = compute_performance(y_true, y_scores)
    fairness = compute_fairness(y_true, y_pred, sensitive)
    ece = expected_calibration_error(y_true, y_scores)
    validation = build_validation_report(perf, fairness, ece)

    print("-> running real drift detection (train vs test distributions)")
    drift = detect_drift(reference=train[FEATURE_NAMES], current=test[FEATURE_NAMES])

    policy = load_policy(POLICY_PATH)
    verdict = evaluate_policy(report=validation, policy=policy)
    evidence = compile_evidence(validation=validation, drift=drift, verdict=verdict)

    evidence_dict = evidence.model_dump()
    evidence_dict["model"] = {
        "name": MODEL_NAME,
        "version": production_version if production_version is not None else "Production",
        "evaluated_rows": int(len(y_true)),
    }

    # Agent reasoning (real LLM when configured); deterministic fallback otherwise.
    decision: str
    rationale: str
    agent_ok = False
    if args.skip_agent:
        decision = _DECISION_MAP[verdict]
        rationale = _fallback_rationale(
            verdict,
            perf["roc_auc"],
            fairness["demographic_parity_difference"],
            ece,
            drift.drifted_features,
        )
    else:
        try:
            from src.agent.graph import build_arbiter_graph

            graph = build_arbiter_graph()
            final_state = graph.invoke({"evidence": evidence, "reasoning_trace": []})
            decision = str(final_state["decision"])
            rationale = str(final_state.get("rationale") or "").strip()
            if not rationale:
                raise RuntimeError("agent returned an empty rationale")
            agent_ok = True
        except Exception as exc:
            print(f"  agent unavailable ({type(exc).__name__}: {exc}) — deterministic fallback")
            decision = _DECISION_MAP[verdict]
            rationale = _fallback_rationale(
                verdict,
                perf["roc_auc"],
                fairness["demographic_parity_difference"],
                ece,
                drift.drifted_features,
            )

    # The graph's decision node already increments the counter when the agent
    # runs; only the deterministic fallback needs it here.
    from src.monitoring.metrics import record_fairness, record_governance_decision

    if not agent_ok:
        record_governance_decision(decision)
    record_fairness(fairness["demographic_parity_difference"])

    # Audit log: local JSONL always, Supabase when reachable.
    from src.audit.logger import log_decision

    log_decision(evidence=evidence_dict, decision=decision, rationale=rationale)

    # Drift/fairness history for the dashboard (real recorded observations).
    now = datetime.now(timezone.utc).isoformat()
    snapshot = {
        "id": f"snap-{datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S')}",
        "model_name": MODEL_NAME,
        "model_version": production_version,
        "created_at": now,
        "drifted_features": drift.drifted_features,
        "dataset_drift": drift.dataset_drift,
        "demographic_parity_diff": fairness["demographic_parity_difference"],
        "equalized_odds_diff": fairness["equalized_odds_difference"],
        "roc_auc": perf["roc_auc"],
        "num_drifted": len(drift.drifted_features),
    }
    _append_drift_history(snapshot)

    # Tag the MLflow run so the registry view carries the governance verdict.
    try:
        from mlflow.tracking import MlflowClient

        client = MlflowClient()
        versions = client.get_latest_versions(MODEL_NAME, stages=["Production"])
        if versions:
            client.set_tag(versions[0].run_id, "governance_decision", decision)
            client.set_tag(versions[0].run_id, "policy_verdict", verdict)
    except Exception as exc:
        print(f"  MLflow tagging skipped: {exc}")

    # Push gauges/counters to Prometheus via the Pushgateway when configured.
    from src.monitoring.metrics import push_if_configured

    push_if_configured(job="arbiter-governance")

    print("\n=== Real governance cycle ===")
    print(f"  rows evaluated     : {len(y_true)}")
    print(f"  ROC-AUC / Gini     : {perf['roc_auc']:.4f} / {perf['gini']:.4f}")
    print(
        f"  DPD / EOD          : {fairness['demographic_parity_difference']:.4f} / "
        f"{fairness['equalized_odds_difference']:.4f}"
    )
    print(f"  ECE                : {ece:.4f}")
    print(f"  drifted features   : {drift.drifted_features or 'none'}")
    print(f"  policy verdict     : {verdict}")
    print(f"  decision           : {decision}")
    print("  audit log          : data/audit/audit_log.jsonl")
    print(f"  drift history      : {DRIFT_HISTORY_PATH}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

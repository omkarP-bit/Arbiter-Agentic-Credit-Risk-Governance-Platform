"""One-shot local bootstrap: dataset -> train -> register -> materialise.

Runs the real training pipeline (``build_splits`` -> ``train_candidate`` ->
MLflow Model Registry) on a synthetic-but-realistic credit dataset, promotes
the result to ``credit_champion/Production``, logs the real held-out metrics to
the MLflow run, and writes the online feature snapshot the serving layer reads.

Usage (from the repo root, with MLflow running on :5000):

    python scripts/bootstrap_local.py
    python scripts/bootstrap_local.py --applicants 5000 --model xgboost

After it finishes:

    uvicorn src.serving.main:app --port 8000
    curl -X POST localhost:8000/predict -H "Content-Type: application/json" \
         -d '{"applicant_id": "A00001"}'
"""

from __future__ import annotations

import argparse
import os
import sys
from datetime import datetime
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO_ROOT))

from src.data.synthetic import TARGET_COLUMN, generate_dataset  # noqa: E402
from src.features.feature_repo import ENTITY_KEY, FEATURE_NAMES  # noqa: E402
from src.features.materialize import materialize_features  # noqa: E402
from src.training.dataset_builder import build_splits  # noqa: E402
from src.training.registry import register_model, transition_stage  # noqa: E402
from src.training.trainer import train_candidate  # noqa: E402

MODEL_NAME = "credit_champion"
DEFAULT_CUTOFF = datetime(2024, 6, 1)
RAW_DATA_PATH = Path("data/raw/loans.parquet")


def main() -> int:
    # MLflow writes emoji to stdout; Windows consoles default to cp1252.
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--applicants", type=int, default=3000)
    parser.add_argument(
        "--model",
        default="logistic_regression",
        choices=["logistic_regression", "xgboost", "lightgbm"],
    )
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    tracking_uri = os.environ.get("MLFLOW_TRACKING_URI", "http://localhost:5000")

    print(f"-> generating {args.applicants} applicants (seed={args.seed})")
    df = generate_dataset(args.applicants, seed=args.seed)
    RAW_DATA_PATH.parent.mkdir(parents=True, exist_ok=True)
    df.to_parquet(RAW_DATA_PATH, index=False)
    print(f"  wrote dataset: {RAW_DATA_PATH} ({len(df)} rows)")

    print(f"-> splitting at {DEFAULT_CUTOFF.date()} and training {args.model}")
    train, test = build_splits(df, target=TARGET_COLUMN, cutoff_date=DEFAULT_CUTOFF)
    X_train = train[FEATURE_NAMES].to_numpy(dtype=float)
    y_train = train[TARGET_COLUMN].to_numpy()
    X_test = test[FEATURE_NAMES].to_numpy(dtype=float)
    y_test = test[TARGET_COLUMN].to_numpy()

    params = (
        {"max_iter": 500, "random_state": args.seed}
        if args.model == "logistic_regression"
        else {"random_state": args.seed}
    )
    run_id = train_candidate(args.model, X_train, y_train, params, tracking_uri=tracking_uri)
    print(f"  MLflow run: {run_id}")

    model_version = register_model(run_id, MODEL_NAME)
    transition_stage(MODEL_NAME, int(model_version.version), "Production", archive_existing=True)
    print(f"  registered {MODEL_NAME} v{model_version.version} -> Production")

    written = materialize_features(df)
    print(f"  materialised online features for {written} applicants")

    # Evaluate the registered model through the same load path the API uses and
    # write the real held-out metrics back to the MLflow run (the dashboard and
    # model gate read these; nothing is invented).
    import mlflow
    import mlflow.sklearn
    from sklearn.metrics import roc_auc_score

    from src.validation.calibration import expected_calibration_error

    mlflow.set_tracking_uri(tracking_uri)
    loaded = mlflow.sklearn.load_model(f"models:/{MODEL_NAME}/Production")
    y_scores = loaded.predict_proba(X_test)[:, 1]
    test_auc = float(roc_auc_score(y_test, y_scores))
    test_ece = float(expected_calibration_error(y_test, y_scores))

    with mlflow.start_run(run_id=run_id):
        mlflow.log_metrics(
            {
                "roc_auc": test_auc,
                "gini": 2 * test_auc - 1,
                "ece": test_ece,
                "test_rows": float(len(y_test)),
            }
        )

    sample = df[FEATURE_NAMES].head(3).to_numpy(dtype=float)
    scores = loaded.predict_proba(sample)[:, 1]

    print(f"  test ROC-AUC: {test_auc:.4f} | Gini: {2 * test_auc - 1:.4f} | ECE: {test_ece:.4f}")
    print(f"  sample scores ({', '.join(df[ENTITY_KEY].head(3))}): {scores.round(4)}")
    print("\nDone. Start the API and try:")
    print(
        '  curl -X POST localhost:8000/predict -H "Content-Type: application/json" '
        '-d \'{"applicant_id": "A00001"}\''
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

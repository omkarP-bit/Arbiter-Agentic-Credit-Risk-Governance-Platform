"""Data-quality HTML report per training run via Evidently (MLOps Plan v2, Phase 5).

Design rules:
* lazy import — Evidently is heavy and optional in some environments; it is
  imported inside the function, never at module level;
* fail-open — any failure (missing package, metric crash, filesystem error)
  is logged and returns ``None``; a quality report must never block training;
* output — one self-contained HTML file under ``artifacts/data_quality/``
  (git-ignored), best-effort logged to the active MLflow run as an artifact.
"""

from __future__ import annotations

import logging
import re
from pathlib import Path

import pandas as pd

logger = logging.getLogger(__name__)

DEFAULT_OUTPUT_DIR = Path("artifacts/data_quality")

_SAFE_NAME = re.compile(r"[^A-Za-z0-9._-]+")


def _report_filename(run_id: str | None) -> str:
    """Sanitize an MLflow run id into a filesystem-safe file name."""
    raw = (run_id or "latest").replace("..", "_")
    return f"quality_{_SAFE_NAME.sub('_', raw)}.html"


def generate_quality_report(
    train: pd.DataFrame,
    test: pd.DataFrame,
    *,
    run_id: str | None = None,
    output_dir: str | Path | None = None,
) -> str | None:
    """Build an Evidently data-quality report comparing *train* (reference) to *test*.

    Metrics: dataset summary, per-column missing values, dataset correlations.

    Args:
        train:       Reference DataFrame (the training split).
        test:        Current DataFrame (the test split).
        run_id:      MLflow run id used to name the report file.
        output_dir:  Override for the output directory.

    Returns:
        The written HTML path, or ``None`` on any failure (fail-open).
    """
    try:
        from evidently.metrics.data_integrity.dataset_missing_values_metric import (
            DatasetMissingValuesMetric,
        )
        from evidently.metrics.data_integrity.dataset_summary_metric import (
            DatasetSummaryMetric,
        )
        from evidently.metrics.data_quality.dataset_correlations_metric import (
            DatasetCorrelationsMetric,
        )
        from evidently.report import Report
    except Exception as exc:
        logger.warning("evidently unavailable — skipping quality report: %s", exc)
        return None

    try:
        report = Report(
            metrics=[
                DatasetSummaryMetric(),
                DatasetMissingValuesMetric(),
                DatasetCorrelationsMetric(),
            ]
        )
        report.run(reference_data=train, current_data=test)

        dest = Path(output_dir) if output_dir else DEFAULT_OUTPUT_DIR
        dest.mkdir(parents=True, exist_ok=True)
        path = dest / _report_filename(run_id)
        report.save_html(str(path))
    except Exception:
        logger.exception("data quality report failed (fail-open, training continues)")
        return None

    # Best-effort: attach the report to the active MLflow run, if any.
    try:
        import mlflow

        if mlflow.active_run() is not None:
            mlflow.log_artifact(str(path))
    except Exception:
        logger.debug("could not log quality report to MLflow", exc_info=True)

    logger.info("data quality report written: %s", path)
    return str(path)

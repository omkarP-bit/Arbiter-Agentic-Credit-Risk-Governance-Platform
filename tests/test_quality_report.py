"""Tests for the Phase 5 Evidently data-quality report.

- real report on a tiny DataFrame → HTML file written (evidently is pinned in
  requirements-ci.txt so it exists in CI too)
- evidently missing → fail-open returns None
- metric crash → fail-open returns None, never raises
- wiring → retrain_task calls generate_quality_report with the MLflow run_id

No test makes a network call.
"""

from __future__ import annotations

import sys
from datetime import datetime
from pathlib import Path
from unittest.mock import patch

import pandas as pd

from src.data.quality_report import generate_quality_report

# ============================================================================
# Fixtures
# ============================================================================


def _df(n: int = 6) -> pd.DataFrame:
    return pd.DataFrame(
        {
            "debt_to_income": [0.2, 0.3, None, 0.5, 0.4, 0.25][:n],
            "credit_utilization": [0.4, 0.1, 0.9, None, 0.3, 0.2][:n],
            "num_delinquencies_24mo": [0, 1, 3, 0, 2, 1][:n],
            "default": [0, 1, 1, 0, 1, 0][:n],
        }
    )


# ============================================================================
# generate_quality_report — happy path
# ============================================================================


class TestReportGeneration:
    def test_writes_html_and_returns_path(self, tmp_path: Path) -> None:
        result = generate_quality_report(
            _df(),
            _df(n=4),
            run_id="abc123",
            output_dir=tmp_path,
        )
        assert result is not None
        path = Path(result)
        assert path.exists()
        assert path.name == "quality_abc123.html"
        # Self-contained HTML document.
        content = path.read_text(encoding="utf-8")
        assert "<html" in content.lower()
        assert len(content) > 1_000

    def test_run_id_is_sanitized_for_filename(self, tmp_path: Path) -> None:
        result = generate_quality_report(
            _df(),
            _df(n=4),
            run_id="../weird id/!",
            output_dir=tmp_path,
        )
        assert result is not None
        name = Path(result).name
        assert "/" not in name
        assert ".." not in name

    def test_missing_run_id_falls_back_to_latest(self, tmp_path: Path) -> None:
        result = generate_quality_report(_df(), _df(n=4), output_dir=tmp_path)
        assert result is not None
        assert Path(result).name == "quality_latest.html"


# ============================================================================
# generate_quality_report — fail-open
# ============================================================================


class TestFailOpen:
    def test_evidently_missing_returns_none(self) -> None:
        """When evidently is not installed the report must silently skip."""
        saved = {k: v for k, v in sys.modules.items() if k.startswith("evidently")}
        for key in list(saved):
            del sys.modules[key]
        sys.modules["evidently"] = None  # type: ignore[assignment]
        try:
            result = generate_quality_report(_df(), _df(n=4))
        finally:
            for key in [k for k in sys.modules if k.startswith("evidently")]:
                del sys.modules[key]
            sys.modules.update(saved)
        assert result is None

    def test_metric_crash_returns_none_without_raising(self, tmp_path: Path) -> None:
        """Any runtime failure inside the report must be swallowed."""
        with patch(
            "evidently.report.Report.run",
            side_effect=RuntimeError("correlations exploded"),
        ):
            result = generate_quality_report(_df(), _df(n=4), output_dir=tmp_path)
        assert result is None

    def test_unwritable_output_dir_returns_none(self, tmp_path: Path) -> None:
        """Filesystem failure must not propagate."""
        blocker = tmp_path / "not_a_dir"
        blocker.write_text("x", encoding="utf-8")
        result = generate_quality_report(
            _df(),
            _df(n=4),
            output_dir=blocker,
        )
        assert result is None


# ============================================================================
# Wiring — retrain_task
# ============================================================================


class TestRetrainTaskWiring:
    def test_retrain_task_generates_quality_report(self) -> None:
        """retrain_task must call generate_quality_report with the run_id."""
        from src.orchestration import flows

        train = _df()
        test = _df(n=4)

        with (
            patch(
                "src.training.dataset_builder.build_splits",
                return_value=(train, test),
            ),
            patch("src.training.trainer.train_candidate", return_value="run_42"),
            patch("src.data.quality_report.generate_quality_report") as mock_report,
            patch("src.features.materialize.materialize_features") as mock_mat,
        ):
            # .fn runs the underlying function directly — no Prefect API needed.
            run_id = flows.retrain_task.fn(
                df=_df(),
                target="default",
                cutoff_date=datetime(2024, 6, 1),
            )

        assert run_id == "run_42"
        mock_report.assert_called_once()
        mock_mat.assert_called_once()
        positional = mock_report.call_args.args
        kwargs = mock_report.call_args.kwargs
        assert positional[0] is train
        assert positional[1] is test
        assert kwargs["run_id"] == "run_42"

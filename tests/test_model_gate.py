"""Tests for the model regression gate (MLOps Plan v2, Phase 2).

Pure numpy/sklearn — no mlflow, xgboost or fairlearn needed.
"""

from __future__ import annotations

from src.model_gate.gate import (
    compare,
    demographic_parity_difference,
    expected_calibration_error,
    main,
)

GOOD = {"roc_auc": 0.90, "ece": 0.02, "dpd": 0.02}


class TestECE:
    def test_ece_perfect_is_zero(self) -> None:
        assert expected_calibration_error([0, 0, 1, 1], [0.0, 0.0, 1.0, 1.0]) == 0.0

    def test_ece_overconfident_is_large(self) -> None:
        assert expected_calibration_error([0, 0, 0, 0], [0.95] * 4) > 0.9


class TestDPD:
    def test_dpd_detects_gap(self) -> None:
        assert demographic_parity_difference([0.9, 0.9, 0.1, 0.1], [1, 1, 0, 0]) == 1.0

    def test_dpd_single_group_is_zero(self) -> None:
        assert demographic_parity_difference([0.9, 0.1], [1, 1]) == 0.0


class TestCompare:
    def test_compare_passes_within_limits(self) -> None:
        ok, _ = compare(GOOD, {"roc_auc": 0.895, "ece": 0.03, "dpd": 0.05})
        assert ok

    def test_compare_fails_on_auc_drop(self) -> None:
        ok, _ = compare(GOOD, {"roc_auc": 0.85, "ece": 0.02, "dpd": 0.02})
        assert not ok

    def test_compare_fails_on_ece_and_dpd(self) -> None:
        assert not compare(GOOD, {"roc_auc": 0.90, "ece": 0.09, "dpd": 0.02})[0]
        assert not compare(GOOD, {"roc_auc": 0.90, "ece": 0.02, "dpd": 0.20})[0]


class TestMain:
    def test_demo_exits_zero(self) -> None:
        assert main(["--demo"]) == 0

    def test_missing_inputs_exit_2(self) -> None:
        assert main([]) == 2

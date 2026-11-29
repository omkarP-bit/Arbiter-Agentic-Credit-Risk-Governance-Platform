"""Tests for the MLOps Plan v2 Phase 1 governance metrics.

Covers:
- record_governance_decision / record_drift / record_fairness / observe_promotion
- push_if_configured — no-op without PUSHGATEWAY_URL, swallow push failures
- All tests use the repo's custom REGISTRY (never the default one).
"""

from __future__ import annotations

import pytest

from src.monitoring import metrics as m


def _val(name: str, labels: dict[str, str] | None = None) -> float:
    return m.REGISTRY.get_sample_value(name, labels) or 0.0


class TestGovernanceMetrics:
    def test_governance_counter_increments_with_label(self) -> None:
        before = _val("governance_decisions_total", {"decision": "promote"})
        m.record_governance_decision("PROMOTE")
        assert _val("governance_decisions_total", {"decision": "promote"}) == before + 1
        assert _val("governance_last_promotion_timestamp_seconds") > 0

    def test_unknown_decision_is_bucketed(self) -> None:
        before = _val("governance_decisions_total", {"decision": "other"})
        m.record_governance_decision("weird-label")
        assert _val("governance_decisions_total", {"decision": "other"}) == before + 1

    def test_human_review_maps_to_review(self) -> None:
        before = _val("governance_decisions_total", {"decision": "review"})
        m.record_governance_decision("human_review")
        assert _val("governance_decisions_total", {"decision": "review"}) == before + 1


class TestDriftMetrics:
    def test_drift_gauges_give_complete_picture(self) -> None:
        m.record_drift(0.4, {"age": True, "income": False})
        assert _val("drift_score") == 0.4
        assert _val("feature_drift", {"feature": "age"}) == 1.0
        assert m.REGISTRY.get_sample_value("feature_drift", {"feature": "income"}) == 0.0


class TestFairnessMetrics:
    def test_fairness_gauge(self) -> None:
        m.record_fairness(0.07)
        assert _val("fairness_dpd") == 0.07


class TestPromotionMetrics:
    def test_promotion_histogram_records_sample(self) -> None:
        before = _val("promotion_duration_seconds_count")
        m.observe_promotion(2.0)
        assert _val("promotion_duration_seconds_count") == before + 1


class TestPredictionRequests:
    def test_requests_counter_increments(self) -> None:
        before = _val("prediction_requests_total")
        m.record_prediction(latency_s=0.02, score=0.5)
        assert _val("prediction_requests_total") == before + 1


class TestPushgateway:
    def test_push_skipped_without_env(self, monkeypatch: pytest.MonkeyPatch) -> None:
        monkeypatch.delenv("PUSHGATEWAY_URL", raising=False)
        m.push_if_configured()  # must not raise

    def test_push_failure_is_swallowed(self, monkeypatch: pytest.MonkeyPatch) -> None:
        def boom(*args: object, **kwargs: object) -> None:
            raise OSError("down")

        monkeypatch.setenv("PUSHGATEWAY_URL", "localhost:1")
        monkeypatch.setattr("prometheus_client.push_to_gateway", boom)
        m.push_if_configured()  # must not raise

"""Defines Prometheus custom metrics (prediction latency, score distribution, error rate) exposed at /metrics."""

from __future__ import annotations

import logging
import os
import time

from prometheus_client import (
    CONTENT_TYPE_LATEST,
    CollectorRegistry,
    Counter,
    Gauge,
    Histogram,
    generate_latest,
)

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Default registry — importable for tests that want to inspect samples.
# ---------------------------------------------------------------------------
REGISTRY = CollectorRegistry(auto_describe=True)

# ---------------------------------------------------------------------------
# Metrics
# ---------------------------------------------------------------------------

PREDICTION_LATENCY = Histogram(
    "prediction_latency_seconds",
    "End-to-end latency of /predict requests in seconds",
    buckets=(0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0),
    registry=REGISTRY,
)

PREDICTION_SCORE = Histogram(
    "prediction_score",
    "Distribution of risk scores returned by /predict",
    buckets=(0.0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0),
    registry=REGISTRY,
)

PREDICTION_ERRORS = Counter(
    "prediction_errors_total",
    "Total number of failed prediction requests",
    registry=REGISTRY,
)


PREDICTION_REQUESTS = Counter(
    "prediction_requests_total",
    "Total number of scoring requests received",
    registry=REGISTRY,
)


def record_prediction(latency_s: float, score: float) -> None:
    """Observe a single prediction's latency and risk score.

    Args:
        latency_s: Wall-clock time of the request in seconds.
        score:     Risk score (0–1) returned by the model.
    """
    PREDICTION_REQUESTS.inc()
    PREDICTION_LATENCY.observe(latency_s)
    PREDICTION_SCORE.observe(score)
    logger.debug("Recorded prediction — latency=%.4fs, score=%.4f", latency_s, score)


def metrics_response() -> tuple[bytes, str]:
    """Generate a Prometheus ``text/plain`` exposition of all registered metrics.

    Returns:
        ``(body_bytes, content_type)`` ready to be returned by a FastAPI route.
    """
    return generate_latest(REGISTRY), CONTENT_TYPE_LATEST


# ---------------------------------------------------------------------------
# Governance / drift / fairness metrics (MLOps Plan v2, Phase 1).
# Every helper here is fail-open: it logs a warning instead of raising so a
# metrics failure can never break serving or training.
# ---------------------------------------------------------------------------

_DECISIONS = {"promote", "reject", "review"}

GOVERNANCE_DECISIONS = Counter(
    "governance_decisions_total",
    "Governance verdicts issued",
    labelnames=("decision",),
    registry=REGISTRY,
)

DRIFT_SCORE = Gauge(
    "drift_score",
    "Latest drift score (0-1)",
    registry=REGISTRY,
)

FEATURE_DRIFT = Gauge(
    "feature_drift",
    "Per-feature drift flag (1 = drifting)",
    labelnames=("feature",),
    registry=REGISTRY,
)

FAIRNESS_DPD = Gauge(
    "fairness_dpd",
    "Demographic parity difference of latest validated model",
    registry=REGISTRY,
)

PROMOTION_DURATION = Histogram(
    "promotion_duration_seconds",
    "Verdict-to-deploy time",
    buckets=(1, 5, 15, 60, 300, 900),
    registry=REGISTRY,
)

LAST_PROMOTION_TS = Gauge(
    "governance_last_promotion_timestamp_seconds",
    "Unix time of the last promote verdict",
    registry=REGISTRY,
)


def push_if_configured(job: str = "arbiter-jobs") -> None:
    """Push the registry to a Pushgateway when ``PUSHGATEWAY_URL`` is set.

    No-op (with a debug log) when the env var is absent, and any push
    failure is swallowed — this runs inside Prefect flows and CLI jobs
    where metrics would otherwise be invisible to Prometheus.
    """
    url = os.environ.get("PUSHGATEWAY_URL", "")
    if not url:
        logger.debug("PUSHGATEWAY_URL not set — skipping push for job=%s", job)
        return
    try:
        from prometheus_client import push_to_gateway

        push_to_gateway(url, job=job, registry=REGISTRY)
    except Exception as exc:
        logger.warning("pushgateway push failed: %s", exc)


def record_governance_decision(decision: str) -> None:
    """Increment the decision counter; a promote verdict also stamps its time.

    ``"human_review"`` is bucketed as ``"review"`` to keep label cardinality low.
    """
    try:
        d = decision.strip().lower()
        if d == "human_review":
            d = "review"
        GOVERNANCE_DECISIONS.labels(decision=d if d in _DECISIONS else "other").inc()
        if d == "promote":
            LAST_PROMOTION_TS.set(time.time())
        push_if_configured()
    except Exception as exc:
        logger.warning("record_governance_decision failed: %s", exc)


def record_drift(score: float, per_feature: dict[str, bool]) -> None:
    """Set the overall drift score and per-feature drift flags."""
    try:
        DRIFT_SCORE.set(score)
        for name, drifting in per_feature.items():
            FEATURE_DRIFT.labels(feature=name).set(1.0 if drifting else 0.0)
        push_if_configured()
    except Exception as exc:
        logger.warning("record_drift failed: %s", exc)


def record_fairness(dpd: float) -> None:
    """Set the latest demographic-parity-difference gauge."""
    try:
        FAIRNESS_DPD.set(dpd)
        push_if_configured()
    except Exception as exc:
        logger.warning("record_fairness failed: %s", exc)


def observe_promotion(seconds: float) -> None:
    """Observe a verdict-to-deploy duration sample."""
    try:
        PROMOTION_DURATION.observe(seconds)
        push_if_configured()
    except Exception as exc:
        logger.warning("observe_promotion failed: %s", exc)

"""Generate Grafana dashboards from the real metric registry (MLOps Plan v2, Phase 3).

Runs against ``src/monitoring.metrics.REGISTRY`` so a typo'd metric name stops
the build with a clear message instead of silently producing empty panels.

Usage:  python observability/grafana/build_dashboards.py
Output: observability/grafana/dashboards/{api-health,score-distribution,governance}.json
"""

from __future__ import annotations

import json
import pathlib
import re
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2]))

from src.monitoring.metrics import REGISTRY  # noqa: E402

# Metric names — must exist in REGISTRY (checked below).
REQ = "prediction_requests_total"
ERR = "prediction_errors_total"
LAT = "prediction_latency_seconds_bucket"
SCORE = "prediction_score_bucket"
DEC = "governance_decisions_total"
DRIFT = "drift_score"
DPD = "fairness_dpd"
PROMO = "promotion_duration_seconds_bucket"

families = {re.sub(r"_total$", "", f.name) for f in REGISTRY.collect()}
for metric in (REQ, ERR, LAT, SCORE, DEC, DRIFT, DPD, PROMO):
    base = re.sub(r"_(total|bucket|sum|count)$", "", metric)
    if base not in families:
        sys.exit(
            f"metric {metric} not in REGISTRY. Known: {sorted(families)}. Edit constants at top."
        )

DS = {"type": "prometheus", "uid": "prometheus"}


def panel(
    pid: int,
    title: str,
    kind: str,
    targets: list[tuple[str, str]],
    x: int,
    y: int,
    w: int = 12,
    h: int = 8,
    unit: str | None = None,
    instant: bool = False,
) -> dict:
    """Build a single Grafana panel dict."""
    p: dict = {
        "id": pid,
        "type": kind,
        "title": title,
        "datasource": DS,
        "gridPos": {"h": h, "w": w, "x": x, "y": y},
        "targets": [
            {
                "refId": chr(65 + i),
                "datasource": DS,
                "expr": e,
                "legendFormat": lg,
                "instant": instant,
            }
            for i, (e, lg) in enumerate(targets)
        ],
    }
    if unit:
        p["fieldConfig"] = {"defaults": {"unit": unit}, "overrides": []}
    return p


def quantile(q: float, metric: str, window: str = "5m") -> str:
    """PromQL histogram-quantile expression."""
    return f"histogram_quantile({q}, sum(rate({metric}[{window}])) by (le))"


def dash(uid: str, title: str, panels: list[dict]) -> dict:
    """Wrap panels in a dashboard document."""
    return {
        "uid": uid,
        "title": title,
        "schemaVersion": 39,
        "version": 1,
        "refresh": "15s",
        "time": {"from": "now-1h", "to": "now"},
        "panels": panels,
    }


DASHBOARDS = {
    "api-health": dash(
        "arbiter-api",
        "Arbiter - API Health",
        [
            panel(
                1,
                "Latency p50/p95/p99",
                "timeseries",
                [
                    (quantile(0.5, LAT), "p50"),
                    (quantile(0.95, LAT), "p95"),
                    (quantile(0.99, LAT), "p99"),
                ],
                0,
                0,
                unit="s",
            ),
            panel(
                2,
                "Requests per second",
                "timeseries",
                [(f"sum(rate({REQ}[1m]))", "rps")],
                12,
                0,
            ),
            panel(
                3,
                "Error rate",
                "stat",
                [
                    (
                        f"sum(rate({ERR}[5m])) / clamp_min(sum(rate({REQ}[5m])), 0.000001)",
                        "errors",
                    )
                ],
                0,
                8,
                w=24,
                h=5,
                unit="percentunit",
                instant=True,
            ),
        ],
    ),
    "score-distribution": dash(
        "arbiter-scores",
        "Arbiter - Score Distribution",
        [
            panel(
                1,
                "Score buckets (rate by le)",
                "timeseries",
                [(f"sum(rate({SCORE}[5m])) by (le)", "{{le}}")],
                0,
                0,
            ),
            panel(
                2,
                "Drift score",
                "stat",
                [(f"max({DRIFT})", "drift")],
                12,
                0,
                instant=True,
            ),
        ],
    ),
    "governance": dash(
        "arbiter-governance",
        "Arbiter - Governance",
        [
            panel(
                1,
                "Decisions by verdict",
                "piechart",
                [(f"sum by (decision) ({DEC})", "{{decision}}")],
                0,
                0,
                instant=True,
            ),
            panel(
                2,
                "Drift score",
                "stat",
                [(f"max({DRIFT})", "drift")],
                12,
                0,
                w=6,
                instant=True,
            ),
            panel(
                3,
                "Fairness DPD",
                "stat",
                [(f"max({DPD})", "dpd")],
                18,
                0,
                w=6,
                instant=True,
            ),
            panel(
                4,
                "Promotion duration p95",
                "gauge",
                [(quantile(0.95, PROMO, "1h"), "p95")],
                12,
                8,
                unit="s",
                instant=True,
            ),
        ],
    ),
}

if __name__ == "__main__":
    out = pathlib.Path(__file__).parent / "dashboards"
    out.mkdir(exist_ok=True)
    for name, d in DASHBOARDS.items():
        (out / (name + ".json")).write_text(json.dumps(d, indent=2), encoding="utf-8")
    print("wrote", len(DASHBOARDS), "dashboards to", out)

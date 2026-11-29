"""Model regression gate: candidate must not regress against champion.

Semantics (MLOps Plan v2, Phase 2):

* fail if the candidate's ROC-AUC is more than 0.01 (absolute) below the champion's
* fail if the candidate's ECE is above 0.05
* fail if the candidate's DPD is above 0.10

Pure numpy/sklearn — no mlflow, xgboost or fairlearn required in CI.

Exit codes: 0 = PASS, 1 = REGRESSION, 2 = ERROR (missing/invalid inputs).
"""

from __future__ import annotations

import argparse
import json
import sys
from typing import Any

import numpy as np


def expected_calibration_error(y_true: Any, y_prob: Any, n_bins: int = 10) -> float:
    """Expected Calibration Error over *n_bins* equal-width confidence bins."""
    y = np.asarray(y_true, dtype=float)
    p = np.asarray(y_prob, dtype=float)
    bins = np.minimum((p * n_bins).astype(int), n_bins - 1)
    ece = 0.0
    for b in range(n_bins):
        mask = bins == b
        if mask.any():
            ece += float(mask.mean()) * abs(float(y[mask].mean()) - float(p[mask].mean()))
    return float(ece)


def demographic_parity_difference(y_prob: Any, sensitive: Any, threshold: float = 0.5) -> float:
    """Absolute difference in positive-prediction rate between the two groups."""
    pred = (np.asarray(y_prob, dtype=float) >= threshold).astype(float)
    s = np.asarray(sensitive).astype(int)
    if not ((s == 0).any() and (s == 1).any()):
        return 0.0
    return float(abs(pred[s == 1].mean() - pred[s == 0].mean()))


def compute_metrics(y_true: Any, y_prob: Any, sensitive: Any) -> dict[str, float]:
    """Compute roc_auc, ece and dpd for a scored dataset."""
    from sklearn.metrics import roc_auc_score

    return {
        "roc_auc": float(roc_auc_score(y_true, y_prob)),
        "ece": expected_calibration_error(y_true, y_prob),
        "dpd": demographic_parity_difference(y_prob, sensitive),
    }


def compare(
    champion: dict[str, float],
    candidate: dict[str, float],
    max_auc_drop: float = 0.01,
    max_ece: float = 0.05,
    max_dpd: float = 0.10,
) -> tuple[bool, list[tuple[str, float, float]]]:
    """Return (pass, rows) where rows are (metric_name, actual, limit) triples."""
    rows = [
        ("roc_auc_drop", champion["roc_auc"] - candidate["roc_auc"], max_auc_drop),
        ("ece", candidate["ece"], max_ece),
        ("dpd", candidate["dpd"], max_dpd),
    ]
    return all(v <= t for _, v, t in rows), rows


def _print(rows: list[tuple[str, float, float]], ok: bool) -> None:
    print(f"{'metric':<14} {'actual':>10} {'limit':>10} {'status':>7}")
    for name, value, limit in rows:
        status = "ok" if value <= limit else "FAIL"
        print(f"{name:<14} {value:>10.4f} {limit:>10.4f} {status:>7}")
    print("RESULT:", "PASS" if ok else "REGRESSION")


def run_demo(max_auc_drop: float, max_ece: float, max_dpd: float) -> int:
    """Deterministic demo: a near-identical candidate must PASS, a degraded one must FAIL."""
    from sklearn.datasets import make_classification
    from sklearn.linear_model import LogisticRegression
    from sklearn.model_selection import train_test_split

    x, y = make_classification(
        n_samples=8000,
        n_features=12,
        n_informative=8,
        n_redundant=2,
        n_clusters_per_class=1,
        random_state=42,
    )
    sens = np.random.default_rng(0).integers(0, 2, size=len(y))
    xtr, xte, ytr, yte, _, ste = train_test_split(x, y, sens, test_size=0.5, random_state=42)

    def fit(cols: list[int], c: float) -> dict[str, float]:
        model = LogisticRegression(C=c, max_iter=1000).fit(xtr[:, cols], ytr)
        return compute_metrics(yte, model.predict_proba(xte[:, cols])[:, 1], ste)

    everything = list(range(12))
    champion = fit(everything, 1.0)
    good = fit(everything, 0.5)
    bad = fit([0, 1], 1.0)

    print("--- near-identical candidate (must PASS)")
    ok_good, rows = compare(champion, good, max_auc_drop, max_ece, max_dpd)
    _print(rows, ok_good)

    print("--- degraded candidate (must FAIL)")
    ok_bad, rows = compare(champion, bad, max_auc_drop, max_ece, max_dpd)
    _print(rows, ok_bad)

    return 0 if (ok_good and not ok_bad) else 1


def main(argv: list[str] | None = None) -> int:
    """CLI entry point. See module docstring for exit codes."""
    ap = argparse.ArgumentParser(description="Model regression gate")
    ap.add_argument("--champion", help="JSON file: roc_auc, ece, dpd")
    ap.add_argument("--candidate", help="JSON file: roc_auc, ece, dpd")
    ap.add_argument("--demo", action="store_true")
    ap.add_argument("--max-auc-drop", type=float, default=0.01)
    ap.add_argument("--max-ece", type=float, default=0.05)
    ap.add_argument("--max-dpd", type=float, default=0.10)
    a = ap.parse_args(argv)

    try:
        if a.demo:
            return run_demo(a.max_auc_drop, a.max_ece, a.max_dpd)
        if not (a.champion and a.candidate):
            print("need --champion and --candidate JSON files, or --demo")
            return 2
        with open(a.champion) as f:
            champion = json.load(f)
        with open(a.candidate) as f:
            candidate = json.load(f)
        ok, rows = compare(champion, candidate, a.max_auc_drop, a.max_ece, a.max_dpd)
        _print(rows, ok)
        return 0 if ok else 1
    except Exception as exc:
        print("gate error:", exc)
        return 2


if __name__ == "__main__":
    sys.exit(main())

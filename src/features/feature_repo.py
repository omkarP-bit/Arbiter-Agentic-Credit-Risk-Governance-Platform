"""Canonical credit-risk feature definitions shared by training and serving.

Replaces the former Feast feature-view module. There is no external feature
store: training "materialises" one row per applicant into a Parquet snapshot
(``src.features.materialize``) and the serving layer loads that snapshot into
memory (``src.features.online_store``). This module is the single source of
truth for feature names/types and the snapshot location.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

FEATURE_VIEW = "credit_features"
ENTITY_KEY = "applicant_id"
DEFAULT_SNAPSHOT_PATH = Path("data/features/online_features.parquet")


@dataclass(frozen=True)
class FeatureSpec:
    """One model input feature."""

    name: str
    dtype: str  # "float" | "int"
    description: str = ""


FEATURES: tuple[FeatureSpec, ...] = (
    FeatureSpec("debt_to_income", "float", "Monthly debt payments / monthly income"),
    FeatureSpec("credit_utilization", "float", "Revolving balance / credit limit"),
    FeatureSpec("num_delinquencies_24mo", "int", "Delinquencies in the last 24 months"),
    FeatureSpec("employment_length_years", "float", "Years in current employment"),
    FeatureSpec("loan_to_value", "float", "Loan amount / collateral value"),
)

# Order matters: serving builds the model input vector in this exact order.
FEATURE_NAMES: list[str] = [spec.name for spec in FEATURES]


def snapshot_path() -> Path:
    """Return the materialised online-feature snapshot path (env-overridable)."""
    override = os.environ.get("ONLINE_FEATURES_PATH")
    return Path(override) if override else DEFAULT_SNAPSHOT_PATH

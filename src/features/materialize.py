"""Materialises the latest feature row per applicant into a Parquet snapshot.

Replaces ``feast materialize`` and the Redis online store: after a training run
(or via ``scripts/bootstrap_local.py``), this writes one row per applicant with
that applicant's most recent feature values to
``data/features/online_features.parquet``, which the serving layer loads into
memory.
"""

from __future__ import annotations

import logging
from pathlib import Path

import pandas as pd

from src.features.feature_repo import ENTITY_KEY, FEATURE_NAMES, snapshot_path

logger = logging.getLogger(__name__)


def materialize_features(
    df: pd.DataFrame,
    *,
    feature_names: list[str] | None = None,
    id_col: str = ENTITY_KEY,
    timestamp_col: str = "as_of_date",
    output_path: str | Path | None = None,
) -> int:
    """Write each applicant's latest feature values to the online snapshot.

    Args:
        df:            Dataset containing ``id_col`` and the feature columns.
        feature_names: Features to store (defaults to :data:`FEATURE_NAMES`).
        id_col:        Column holding the applicant identifier.
        timestamp_col: Column used to order rows; ignored when absent.
        output_path:   Override for the snapshot path.

    Returns:
        The number of applicant rows written.

    Raises:
        ValueError: If a required column is missing.
    """
    names = feature_names or FEATURE_NAMES

    missing = [name for name in names if name not in df.columns]
    if missing:
        raise ValueError(f"Cannot materialise: missing feature column(s) {missing}")
    if id_col not in df.columns:
        raise ValueError(f"Cannot materialise: missing id column {id_col!r}")
    if df.empty:
        return 0

    frame = df
    if timestamp_col in df.columns:
        frame = frame.sort_values(timestamp_col)

    # One row per applicant — the most recent one.
    latest = frame.drop_duplicates(subset=[id_col], keep="last")

    snapshot = latest[[id_col, *names]].copy()
    path = Path(output_path) if output_path else snapshot_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    snapshot.to_parquet(path, index=False)

    logger.info("Materialised %d applicant(s) to %s", len(snapshot), path)
    return len(snapshot)

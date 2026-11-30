"""File-backed online feature store used by the serving layer (no Feast, no Redis).

The training pipeline (or ``scripts/bootstrap_local.py``) "materialises" a
snapshot: one row per applicant holding that applicant's latest feature values,
written to ``data/features/online_features.parquet``. Serving loads the
snapshot once into an in-process dict and answers lookups from memory, with a
short-lived cache in front.

The snapshot is reloaded automatically when the file's mtime changes, so a new
training run's materialisation is picked up without restarting the API.
"""

from __future__ import annotations

import logging
import time
from pathlib import Path
from typing import Any

import pandas as pd

from src.features.feature_repo import ENTITY_KEY, snapshot_path

logger = logging.getLogger(__name__)

_DEFAULT_TTL_S: float = 5.0
_cache: dict[tuple[str, frozenset[str]], tuple[float, dict[str, Any]]] = {}
_store: dict[str, dict[str, Any]] | None = None
_store_path: Path | None = None
_store_mtime: float | None = None


def _load_store(path: Path) -> dict[str, dict[str, Any]]:
    """Read the snapshot Parquet into ``{applicant_id: {feature: value}}``."""
    frame = pd.read_parquet(path)
    if ENTITY_KEY not in frame.columns:
        raise ValueError(f"Feature snapshot {path} is missing column {ENTITY_KEY!r}")
    latest = frame.drop_duplicates(subset=[ENTITY_KEY], keep="last")
    return {
        str(row[ENTITY_KEY]): {name: value for name, value in row.items() if name != ENTITY_KEY}
        for _, row in latest.iterrows()
    }


def _get_store() -> dict[str, dict[str, Any]]:
    """Return the in-memory snapshot, reloading when the file changes."""
    global _store, _store_path, _store_mtime
    path = snapshot_path()
    try:
        mtime = path.stat().st_mtime
    except OSError as exc:
        raise RuntimeError(
            f"Online feature snapshot not found at {path} — run "
            "scripts/bootstrap_local.py (or the training pipeline) to materialise it."
        ) from exc

    if _store is None or _store_path != path or _store_mtime != mtime:
        _store = _load_store(path)
        _store_path = path
        _store_mtime = mtime
        logger.info("Loaded %d applicant feature row(s) from %s", len(_store), path)
    return _store


def _reset_store() -> None:
    """Drop the in-memory snapshot (tests / forced reload)."""
    global _store, _store_path, _store_mtime
    _store = None
    _store_path = None
    _store_mtime = None


def _cache_key(entity_id: str, feature_refs: list[str]) -> tuple[str, frozenset[str]]:
    return (entity_id, frozenset(feature_refs))


def _coerce(value: Any) -> Any:
    """Normalise numpy scalars to plain Python numbers for JSON responses."""
    try:
        return float(value)
    except (TypeError, ValueError):
        return value


async def get_online_features(
    entity_id: str,
    feature_refs: list[str],
    *,
    ttl_s: float = _DEFAULT_TTL_S,
) -> dict[str, Any]:
    """Fetch features from the in-memory snapshot with a short-lived cache.

    Args:
        entity_id:    The applicant/entity key to look up.
        feature_refs: Fully qualified feature references, e.g.
                      ``["credit_features:debt_to_income"]``.
        ttl_s:        Cache time-to-live in seconds (default 5).

    Returns:
        A dict mapping feature names to their values.

    Raises:
        KeyError:     If the applicant is not in the snapshot.
        RuntimeError: If the snapshot is missing or unreadable.
    """
    key = _cache_key(entity_id, feature_refs)

    # Serve from cache when still valid.
    if key in _cache:
        cached_at, cached_val = _cache[key]
        if (time.monotonic() - cached_at) < ttl_s:
            logger.debug("Cache HIT for entity=%s", entity_id)
            return cached_val

    row = _get_store().get(str(entity_id))
    if row is None:
        raise KeyError(f"No materialised features for applicant_id={entity_id!r}")

    # Strip the "<view>:" prefix from each reference, e.g. "credit_features:x" → "x".
    names = [ref.split(":", 1)[1] for ref in feature_refs]
    result: dict[str, Any] = {name: _coerce(row[name]) for name in names if name in row}

    _cache[key] = (time.monotonic(), result)
    logger.debug("Cache SET for entity=%s", entity_id)
    return result


def clear_cache() -> None:
    """Evict cached lookups and the in-memory snapshot (useful in tests)."""
    _cache.clear()
    _reset_store()
